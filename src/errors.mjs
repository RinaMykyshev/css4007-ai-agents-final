// Two error types keep failure handling explicit.
// LLMError  - the model/API failed (network, 429, 5xx, bad key...).
// ToolError - a tool failed in a *known* way; `retryable` tells the agent if trying again makes sense.
export class LLMError extends Error {
  constructor(message, { retryable = false, status = null } = {}) {
    super(message);
    this.name = 'LLMError';
    this.retryable = retryable;
    this.status = status;
  }
}

export class ToolError extends Error {
  constructor(code, message, { retryable = false } = {}) {
    super(message);
    this.name = 'ToolError';
    this.code = code;
    this.retryable = retryable;
  }
}
