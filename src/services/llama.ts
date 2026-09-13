import { initLlama, LlamaContext } from 'llama.rn';
import type { RNLlamaOAICompatibleMessage, TokenData } from 'llama.rn';

let currentContext: LlamaContext | null = null;
let currentModelPath: string | null = null;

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
      n_predict: 512,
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
  };
}

export async function stopCompletion(): Promise<void> {
  if (currentContext) {
    await currentContext.stopCompletion();
  }
}
