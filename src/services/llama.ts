import { initLlama, LlamaContext } from 'llama.rn';
import type { RNLlamaOAICompatibleMessage, TokenData } from 'llama.rn';

let currentContext: LlamaContext | null = null;
let currentModelPath: string | null = null;

// Shared with chatContext.ts: how many tokens of context budget a reply is
// allowed. Previously this was hardcoded to 512 here while chatContext.ts
// separately reserved its own 512 for the prompt budget — two magic numbers
// that happened to match by coincidence, not by connection. A single source
// of truth here means they can't drift apart again. Bumped from 512 to 1024
// after a real device report of responses cutting off mid-sentence/mid-list
// — 512 tokens (~380-400 words) is too tight for a detailed multi-item
// response.
export const RESPONSE_RESERVE_TOKENS = 1024;

export function isModelLoaded(modelPath: string): boolean {
  return currentContext !== null && currentModelPath === modelPath;
}

export async function loadModel(
  modelPath: string,
  contextSize: number,
  onProgress?: (fraction: number) => void,
): Promise<LlamaContext> {
  if (currentContext && currentModelPath === modelPath) {
    return currentContext;
  }
  if (currentContext) {
    await currentContext.release();
    currentContext = null;
    currentModelPath = null;
  }

  const context = await initLlama(
    {
      model: modelPath,
      n_ctx: contextSize,
    },
    progress => onProgress?.(progress / 100),
  );

  currentContext = context;
  currentModelPath = modelPath;
  return context;
}

export async function unloadModel(): Promise<void> {
  if (currentContext) {
    await currentContext.release();
    currentContext = null;
    currentModelPath = null;
  }
}

// Used by the context-usage indicator (decision D12) to measure how many
// tokens the current prompt will cost before sending it.
export async function countTokens(text: string): Promise<number> {
  if (!currentContext) {
    return 0;
  }
  const result = await currentContext.tokenize(text);
  return result.tokens.length;
}

export type CompletionOutcome = {
  content: string;
  tokensEvaluated: number;
  contextFull: boolean;
  // True when generation stopped because it hit n_predict, not because the
  // model reached a natural end-of-response — the response was cut short.
  truncated: boolean;
};

export async function streamCompletion(
  messages: RNLlamaOAICompatibleMessage[],
  onToken: (partialText: string) => void,
): Promise<CompletionOutcome> {
  if (!currentContext) {
    throw new Error('No model loaded');
  }

  let accumulated = '';
  const result = await currentContext.completion(
    {
      messages,
      n_predict: RESPONSE_RESERVE_TOKENS,
      // Lower than llama.cpp's default (0.8) to make small-model factual
      // answers less prone to confidently inventing specifics (names,
      // dates, claims) it isn't actually sure of. This reduces, but can't
      // eliminate, hallucination at this model size — see the system
      // prompt in chatContext.ts for the other half of that mitigation.
      temperature: 0.6,
    },
    (data: TokenData) => {
      accumulated += data.token;
      onToken(accumulated);
    },
  );

  return {
    content: result.content || accumulated,
    tokensEvaluated: result.tokens_evaluated,
    // llama.cpp's own overflow signal — a backstop behind our own
    // sliding-window pruning (decision D10), not a replacement for it.
    contextFull: result.context_full,
    truncated: Boolean(result.stopped_limit),
  };
}

export async function stopCompletion(): Promise<void> {
  if (currentContext) {
    await currentContext.stopCompletion();
  }
}
