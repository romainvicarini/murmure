export interface LlmRequest {
  system: string;
  text: string;
  maxTokens: number;
  signal?: AbortSignal;
}

export interface LlmResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

export interface LlmProvider {
  id: string;
  model: string;
  complete(req: LlmRequest): Promise<LlmResult>;
}

export class LlmUnavailableError extends Error {
  constructor(message: string, readonly reason: 'quota' | 'auth' | 'network' | 'server' | 'timeout') {
    super(message);
  }
}
