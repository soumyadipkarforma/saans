// Kept apart from geminiClient so the main bundle never pulls in the Gemini SDK
// (a type-only import is erased at build time).
import type { Content, Tool } from '@google/genai';

export interface LlmClient {
  generate(req: {
    system: string;
    contents: Content[];
    tools: Tool[];
    /** Aborts the call when the turn's total time budget runs out. */
    signal?: AbortSignal;
  }): Promise<{
    text?: string | undefined;
    calls: { name: string; args: Record<string, unknown> | undefined }[];
    /** The model's own message, echoed back verbatim in the next request (keeps thought signatures). */
    modelContent?: Content | undefined;
  }>;
}

type LlmErrorCode = 'keyInvalid' | 'quota' | 'geminiDown';

// The message is only the code, so an error can never carry the API key.
export class LlmError extends Error {
  constructor(readonly code: LlmErrorCode) {
    super(code);
    this.name = 'LlmError';
  }
}
