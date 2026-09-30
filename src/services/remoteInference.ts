import type { RNLlamaOAICompatibleMessage } from 'llama.rn';
import type { CompletionOutcome, SamplingParams } from './llama';

// Mirrors llama.ts's shape so ChatScreen can branch cleanly between the
// on-device and remote paths, but the actual mechanics differ in one
// important way: the streaming spike (see the remote-inference plan, step
// 1) found RN 0.87.1's fetch doesn't expose a readable response.body on
// iOS at all — it buffers the whole response before resolving. So this
// isn't "streaming over HTTP" the way the on-device path streams tokens;
// it's a single request/response, with stream: false, and the full reply
// only becomes available all at once when it resolves.

// Same reasoning as DownloadCancelledError (modelStore.ts) — a Stop tap
// mid-generation aborts the one pending fetch, and that needs to read as
// "the user asked for this," not a failure, to whoever's awaiting
// runRemoteCompletion.
export class RemoteCompletionCancelledError extends Error {
  constructor() {
    super('Remote completion cancelled');
    this.name = 'RemoteCompletionCancelledError';
  }
}

export type CheckRemoteConnectionResult = {
  ok: boolean;
  contextSize?: number;
  error?: string;
};

const CONNECT_TIMEOUT_MS = 5000;

// Only one remote completion (and therefore one abort target) is ever in
// flight at a time — same one-at-a-time assumption the rest of this app
// already makes about inference (see llama.ts's loadModelChain).
let activeAbortController: AbortController | null = null;

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '');
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function describeConnectionError(error: unknown): string {
  if (error instanceof Error && error.name === 'AbortError') {
    return 'Timed out — check the address and that the server is running on the same network.';
  }
  return error instanceof Error ? error.message : 'Could not reach the server.';
}

// Checks reachability via /v1/models — the one endpoint both llama-server
// and Ollama's OpenAI-compatible surface actually expose — then makes a
// second, best-effort attempt at /props (llama-server-only) purely to
// read its live n_ctx. A server that doesn't have /props (Ollama, or any
// server that isn't llama-server) is still a perfectly valid connection;
// it just won't get an auto-detected context size, and falls back to
// whatever's configured instead.
export async function checkRemoteConnection(baseUrl: string): Promise<CheckRemoteConnectionResult> {
  const url = normalizeBaseUrl(baseUrl);
  if (!url) {
    return { ok: false, error: 'Enter a server address first.' };
  }

  try {
    const response = await fetchWithTimeout(`${url}/v1/models`, {}, CONNECT_TIMEOUT_MS);
    if (!response.ok) {
      return { ok: false, error: `Server responded with ${response.status}.` };
    }
  } catch (error) {
    return { ok: false, error: describeConnectionError(error) };
  }

  let contextSize: number | undefined;
  try {
    const propsResponse = await fetchWithTimeout(`${url}/props`, {}, CONNECT_TIMEOUT_MS);
    if (propsResponse.ok) {
      const data = await propsResponse.json();
      const n_ctx = data?.default_generation_settings?.n_ctx;
      contextSize = typeof n_ctx === 'number' ? n_ctx : undefined;
    }
  } catch {
    // No /props (Ollama, or anything else) — contextSize just stays
    // undefined; not a connection failure.
  }

  return { ok: true, contextSize };
}

export async function runRemoteCompletion(
  baseUrl: string,
  messages: RNLlamaOAICompatibleMessage[],
  sampling: SamplingParams,
  maxTokens: number,
): Promise<CompletionOutcome> {
  const url = normalizeBaseUrl(baseUrl);
  const controller = new AbortController();
  activeAbortController = controller;
  const startedAt = Date.now();

  try {
    let response: Response;
    try {
      response = await fetch(`${url}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages,
          temperature: sampling.temperature,
          top_p: sampling.topP,
          top_k: sampling.topK,
          min_p: sampling.minP,
          repeat_penalty: sampling.repeatPenalty,
          max_tokens: maxTokens,
          stream: false,
        }),
        signal: controller.signal,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new RemoteCompletionCancelledError();
      }
      throw new Error(describeConnectionError(error));
    }

    if (!response.ok) {
      throw new Error(`Remote server responded with ${response.status}.`);
    }

    const data = await response.json();
    const content: string = data?.choices?.[0]?.message?.content ?? '';
    const finishReason: string | undefined = data?.choices?.[0]?.finish_reason;
    const completionTokens: number | undefined = data?.usage?.completion_tokens;
    const elapsedSeconds = (Date.now() - startedAt) / 1000;
    // llama-server reports its own timings; Ollama's OpenAI-compat
    // endpoint doesn't, so this falls back to wall-clock math (which
    // also counts network latency, making it a rougher number than the
    // on-device figure, but still an honest "about this fast" signal).
    const reportedTokensPerSecond = data?.timings?.predicted_per_second;
    const tokensPerSecond =
      typeof reportedTokensPerSecond === 'number'
        ? reportedTokensPerSecond
        : completionTokens && elapsedSeconds > 0
          ? completionTokens / elapsedSeconds
          : 0;

    return {
      content,
      tokensEvaluated: data?.usage?.prompt_tokens ?? 0,
      // No reliable cross-server signal for this the way llama.rn's own
      // context_full flag is — chatContext.ts's sliding-window pruning is
      // the real backstop regardless of what this reports.
      contextFull: false,
      truncated: finishReason === 'length',
      tokensPerSecond,
    };
  } finally {
    if (activeAbortController === controller) {
      activeAbortController = null;
    }
  }
}

export async function stopRemoteCompletion(): Promise<void> {
  activeAbortController?.abort();
}

// Best-effort: llama-server exposes /tokenize; Ollama doesn't reliably.
// Falls back to a rough character-based estimate rather than failing
// outright — this is documented as an approximation everywhere it's used
// (chatContext.ts's budget math), not parity with the on-device tokenizer.
export async function countRemoteTokens(baseUrl: string, text: string): Promise<number> {
  const url = normalizeBaseUrl(baseUrl);
  try {
    const response = await fetchWithTimeout(
      `${url}/tokenize`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: text }),
      },
      CONNECT_TIMEOUT_MS,
    );
    if (response.ok) {
      const data = await response.json();
      if (Array.isArray(data?.tokens)) {
        return data.tokens.length;
      }
    }
  } catch {
    // Falls through to the estimate below.
  }
  // ~4 characters/token is a common rough estimate for English text —
  // same figure already used for the attachment character cap
  // (fileAttachment.ts).
  return Math.ceil(text.length / 4);
}
