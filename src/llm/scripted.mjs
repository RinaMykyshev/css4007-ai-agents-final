// A deterministic fake model used by tests and by the offline demo (`--mock`).
// It is NOT used for the real assignment demo: tool selection there is done by a real LLM.
export class ScriptedModel {
  constructor({ plans = [], steps = [] } = {}) {
    this.plans = [...plans];   // answers for calls WITHOUT tools (planner / replanner)
    this.steps = [...steps];   // answers for calls WITH tools (the agent loop)
    this.calls = [];
    this.provider = 'scripted'; this.model = 'scripted';
  }
  async complete(messages, tools = []) {
    this.calls.push({ messages: structuredClone(messages), tools: tools.map((t) => t.name) });
    const queue = tools.length === 0 ? this.plans : this.steps;
    if (tools.length === 0 && queue.length === 0) return say(JSON.stringify({ steps: ['Get courses', 'Get deadlines', 'Build schedule', 'Report'] }));
    if (queue.length === 0) throw new Error('ScriptedModel: script exhausted');
    const next = queue.length === 1 && this.repeatLast ? queue[0] : queue.shift();
    return typeof next === 'function' ? next(messages) : next;
  }
}

let counter = 0;
export const call = (name, args, id) => ({ text: '', toolCalls: [{ id: id ?? `call_${++counter}`, name, arguments: args }], usage: { totalTokens: 100 } });
export const calls = (...list) => ({ text: '', toolCalls: list.map(([name, args]) => ({ id: `call_${++counter}`, name, arguments: args })), usage: { totalTokens: 100 } });
export const say = (text) => ({ text, toolCalls: [], usage: { totalTokens: 100 } });
