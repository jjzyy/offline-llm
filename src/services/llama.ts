import { initLlama, LlamaContext } from 'llama.rn';
import type { RNLlamaOAICompatibleMessage, TokenData } from 'llama.rn';

let currentContext: LlamaContext | null = null;
let currentModelPath: string | null = null;

// The real default now lives in preferences.ts (DEFAULT_MAX_RESPONSE_TOKENS,
// user-adjustable in Settings) — this is only a fallback for a caller that
// doesn't pass one. Originally hardcoded to 512 here while chatContext.ts
// separately reserved its own 512 for the prompt budget — two magic numbers
// that happened to match by coincidence, not by connection; both read the
// same value from preferences.ts now, via whoever calls them, so they can't
// drift apart again the way they briefly did.
const DEFAULT_MAX_RESPONSE_TOKENS = 1024;

export function isModelLoaded(modelPath: string): boolean {
  return currentContext !== null && currentModelPath === modelPath;
}

// Every call chains onto this rather than running immediately — switching
// models (D-series mid-chat switching) can trigger a new loadModel() call
// before a previous release()/initLlama() pair has actually finished on
// the native side, since neither of those is instantaneous and nothing
// else was serializing them. Two overlapping release+init sequences racing
// against the same underlying native context was causing real crashes when
// switching models back and forth in quick succession. Chaining onto the
// tail of this promise (regardless of whether the previous call succeeded
// or failed) guarantees only one release/init sequence ever runs at a time.
let loadModelChain: Promise<unknown> = Promise.resolve();

export function loadModel(
  modelPath: string,
  contextSize: number,
  onProgress?: (fraction: number) => void,
): Promise<LlamaContext> {
  const run = async (): Promise<LlamaContext> => {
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
  };

  const result = loadModelChain.then(run, run);
  // Swallow here so a failed load doesn't permanently wedge the chain for
  // every load after it — the caller of loadModel() still sees the
  // rejection via `result`, which is returned below untouched.
  loadModelChain = result.catch(() => undefined);
  return result;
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
  // llama.cpp's own measured generation throughput for this reply — shown
  // in the UI as a lightweight, honest "here's actually how fast this ran"
  // signal, not an estimate.
  tokensPerSecond: number;
};

export type SamplingParams = {
  temperature: number;
  topK: number;
  topP: number;
  minP: number;
  repeatPenalty: number;
};

// Commonly-used llama.cpp defaults — see preferences.ts's DEFAULT_SAMPLING,
// the actual source of truth the UI reads/writes. Tuning these specifically
// to reduce hallucination didn't seem worth chasing further; the system
// prompt in chatContext.ts is doing the real work of that mitigation.
// User-adjustable via Settings (presets) and Settings > Advanced (precise).
const DEFAULT_SAMPLING: SamplingParams = {
  temperature: 0.7,
  topK: 50,
  topP: 0.95,
  minP: 0.05,
  repeatPenalty: 1.1,
};

export async function streamCompletion(
  messages: RNLlamaOAICompatibleMessage[],
  onToken: (partialText: string) => void,
  sampling: SamplingParams = DEFAULT_SAMPLING,
  maxTokens: number = DEFAULT_MAX_RESPONSE_TOKENS,
): Promise<CompletionOutcome> {
  if (!currentContext) {
    throw new Error('No model loaded');
  }

  let accumulated = '';
  const result = await currentContext.completion(
    {
      messages,
      n_predict: maxTokens,
      temperature: sampling.temperature,
      top_k: sampling.topK,
      top_p: sampling.topP,
      min_p: sampling.minP,
      penalty_repeat: sampling.repeatPenalty,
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
    tokensPerSecond: result.timings.predicted_per_second,
  };
}

export async function stopCompletion(): Promise<void> {
  if (currentContext) {
    await currentContext.stopCompletion();
  }
}
