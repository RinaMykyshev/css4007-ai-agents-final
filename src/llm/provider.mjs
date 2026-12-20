import { randomUUID } from 'node:crypto';
import { LLMError } from '../errors.mjs';

// Provider adapter. The agent talks to ONE interface:
//   model.complete(messages, tools) -> { text, toolCalls: [{id, name, arguments}], usage: {totalTokens} }
// Internal message format (provider independent):
//   {role:'system'|'user', content}
//   {role:'assistant', content, toolCalls?: [{id,name,arguments}]}
//   {role:'tool', toolCallId, name, content, isError?}

const DEFAULT_MODELS = { anthropic: 'claude-haiku-5-5', openai: 'gpt-4o-mini', ollama: 'llama3.1', gemini: 'gemini-3.8-flash', groq: 'openai/gpt-oss-20b' };

export function createModel(env = process.env, fetchImpl = globalThis.fetch) {
  const provider = (env.LLM_PROVIDER || 'anthropic').toLowerCase();
  if (!DEFAULT_MODELS[provider]) throw new LLMError(`Unknown LLM_PROVIDER "${provider}" (use anthropic, openai, gemini, groq or ollama)`);
  const model = env.LLM_MODEL || DEFAULT_MODELS[provider];
  const apiKey = env.LLM_API_KEY;
  if (provider !== 'ollama' && !apiKey) throw new LLMError('LLM_API_KEY is not set (copy .env.example to .env)');
  const timeoutMs = Number(env.LLM_TIMEOUT_MS || 30000);

  return {
    provider, model,
    async complete(messages, tools = []) {
      const { url, headers, body, parse } = provider === 'anthropic'
        ? buildAnthropic({ model, apiKey, baseUrl: env.LLM_BASE_URL || undefined, messages, tools })
        : provider === 'gemini'
          ? buildGemini({ model, apiKey, baseUrl: env.LLM_BASE_URL || undefined, messages, tools })
          : buildOpenAI({ model, apiKey, baseUrl: env.LLM_BASE_URL || (provider === 'ollama' ? 'http://localhost:11434/v1' : provider === 'groq' ? 'https://api.groq.com/openai/v1' : 'https://api.openai.com/v1'), messages, tools });
      let res;
      try {
        res = await fetchImpl(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
      } catch (e) {
        throw new LLMError(`Network/timeout error: ${e.name}`, { retryable: true }); // never include headers (keys) in messages
      }
      if (!res.ok) {
        const retryable = res.status === 429 || res.status >= 500;
        throw new LLMError(`LLM API returned HTTP ${res.status}`, { retryable, status: res.status });
      }
      let json;
      try { json = await res.json(); } catch { throw new LLMError('LLM API returned invalid JSON', { retryable: true }); }
      return parse(json);
    },
  };
}

// ---------- Anthropic Messages API ----------
export function buildAnthropic({ model, apiKey, baseUrl = 'https://api.anthropic.com', messages, tools }) {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const out = [];
  const push = (role, blocks) => {            // merge consecutive same-role messages (API requires alternation)
    const last = out[out.length - 1];
    if (last && last.role === role) last.content.push(...blocks); else out.push({ role, content: blocks });
  };
  for (const m of messages) {
    if (m.role === 'user') push('user', [{ type: 'text', text: m.content }]);
    else if (m.role === 'tool') push('user', [{ type: 'tool_result', tool_use_id: m.toolCallId, content: m.content, is_error: !!m.isError }]);
    else if (m.role === 'assistant') {
      const blocks = [];
      if (m.content) blocks.push({ type: 'text', text: m.content });
      for (const c of m.toolCalls ?? []) blocks.push({ type: 'tool_use', id: c.id, name: c.name, input: c.arguments });
      if (blocks.length) push('assistant', blocks);
    }
  }
  // tool_result blocks must come first inside a user turn
  for (const m of out) if (m.role === 'user') m.content.sort((a, b) => (b.type === 'tool_result') - (a.type === 'tool_result'));
  const body = { model, max_tokens: 1500, system, messages: out };
  if (tools.length) body.tools = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
  return {
    url: `${baseUrl}/v1/messages`,
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body,
    parse: (json) => ({
      text: (json.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim(),
      toolCalls: (json.content ?? []).filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, name: b.name, arguments: b.input })),
      usage: { totalTokens: (json.usage?.input_tokens ?? 0) + (json.usage?.output_tokens ?? 0) },
    }),
  };
}

// ---------- Gemini native generateContent API ----------
// Replay provider parts verbatim: Gemini may require opaque thought signatures
// for subsequent tool-response turns. Never expose these parts in traces/UI.
export function buildGemini({ model, apiKey, baseUrl = 'https://generativelanguage.googleapis.com/v1beta', messages, tools }) {
  const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n');
  const contents = [];
  const nativeIds = new Map();
  const push = (role, parts) => {
    if (!parts.length) return;
    const last = contents.at(-1);
    if (last?.role === role) last.parts.push(...parts);
    else contents.push({ role, parts: [...parts] });
  };
  for (const m of messages) {
    if (m.role === 'user') push('user', [{ text: m.content }]);
    else if (m.role === 'assistant') {
      const parts = m.providerParts ?? [
        ...(m.content ? [{ text: m.content }] : []),
        ...(m.toolCalls ?? []).map(c => ({ functionCall: { name: c.name, args: c.arguments } })),
      ];
      const calls = parts.filter(p => p.functionCall);
      (m.toolCalls ?? []).forEach((c, i) => nativeIds.set(c.id, calls[i]?.functionCall?.id));
      push('model', parts);
    } else if (m.role === 'tool') {
      const response = safeJson(m.content);
      const id = nativeIds.get(m.toolCallId);
      push('user', [{ functionResponse: { name: m.name, response, ...(id ? { id } : {}) } }]);
    }
  }
  const body = { contents };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  if (tools.length) body.tools = [{ functionDeclarations: tools.map(t => ({ name: t.name, description: t.description, parametersJsonSchema: t.parameters })) }];
  return {
    url: `${baseUrl.replace(/\/$/, '')}/models/${encodeURIComponent(model.replace(/^models\//, ''))}:generateContent`,
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    body,
    parse: json => {
      const candidate = json.candidates?.[0];
      const parts = candidate?.content?.parts;
      if (!Array.isArray(parts) || !parts.length) throw new LLMError('Gemini API returned no response. Check model availability and permissions.');
      return {
        text: parts.filter(p => !p.thought && typeof p.text === 'string').map(p => p.text).join('\n').trim(),
        toolCalls: parts.filter(p => p.functionCall).map(p => ({
          id: p.functionCall.id || randomUUID(), name: p.functionCall.name, arguments: p.functionCall.args ?? {},
        })),
        providerParts: parts,
        usage: { totalTokens: json.usageMetadata?.totalTokenCount ?? 0 },
      };
    },
  };
}

// ---------- OpenAI-compatible Chat Completions (OpenAI, Ollama, Groq, ...) ----------
export function buildOpenAI({ model, apiKey, baseUrl, messages, tools }) {
  const out = [];
  for (const m of messages) {
    if (m.role === 'system' || m.role === 'user') out.push({ role: m.role, content: m.content });
    else if (m.role === 'tool') out.push({ role: 'tool', tool_call_id: m.toolCallId, content: m.content });
    else if (m.role === 'assistant') {
      const msg = { role: 'assistant', content: m.content || null };
      if (m.toolCalls?.length) msg.tool_calls = m.toolCalls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.arguments) } }));
      out.push(msg);
    }
  }
  const body = { model, messages: out };
  if (tools.length) body.tools = tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));
  const headers = { 'content-type': 'application/json' };
  if (apiKey) headers.authorization = `Bearer ${apiKey}`;
  return {
    url: `${baseUrl}/chat/completions`, headers, body,
    parse: (json) => {
      const msg = json.choices?.[0]?.message ?? {};
      return {
        text: (msg.content ?? '').trim(),
        toolCalls: (msg.tool_calls ?? []).map((c) => ({ id: c.id, name: c.function?.name, arguments: safeJson(c.function?.arguments) })),
        usage: { totalTokens: json.usage?.total_tokens ?? 0 },
      };
    },
  };
}

// Malformed tool arguments from the model must not crash us - they become an object the validator rejects.
function safeJson(raw) {
  if (raw && typeof raw === 'object') return raw;
  try { return JSON.parse(raw || '{}'); } catch { return { __parse_error: String(raw).slice(0, 80) }; }
}
