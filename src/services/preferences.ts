import { getDb } from './db';

async function getPreference(key: string): Promise<string | null> {
  const db = await getDb();
  const [result] = await db.executeSql('SELECT value FROM preferences WHERE key = ?;', [key]);
  if (result.rows.length === 0) {
    return null;
  }
  return result.rows.item(0).value;
}

async function setPreference(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.executeSql('INSERT OR REPLACE INTO preferences (key, value) VALUES (?, ?);', [
    key,
    value,
  ]);
}

const DEFAULT_MODEL_KEY = 'defaultModelId';

export async function getDefaultModelId(): Promise<string | null> {
  return getPreference(DEFAULT_MODEL_KEY);
}

export async function setDefaultModelId(modelId: string): Promise<void> {
  await setPreference(DEFAULT_MODEL_KEY, modelId);
}

// Sampling parameters — the three-preset picker on the main Settings screen
// only ever touches temperature, but llama.cpp exposes several more knobs
// that actually affect response character. Kept as one object/one set of
// keys so the "Advanced" screen and the simple preset picker stay in sync
// without duplicating storage logic.
export type SamplingParams = {
  temperature: number;
  topK: number;
  topP: number;
  minP: number;
  repeatPenalty: number;
};

// Common, widely-used llama.cpp defaults (matching what llama.cpp itself
// ships with) rather than values tuned specifically for this app — same
// reasoning as the earlier temperature/top_k revert: chasing a "better"
// combination without a concrete problem to fix wasn't worth it.
export const DEFAULT_SAMPLING: SamplingParams = {
  temperature: 0.7,
  topK: 50,
  topP: 0.95,
  minP: 0.05,
  repeatPenalty: 1.1,
};

export const DEFAULT_TEMPERATURE = DEFAULT_SAMPLING.temperature;

const SAMPLING_KEYS: Record<keyof SamplingParams, string> = {
  temperature: 'temperature',
  topK: 'topK',
  topP: 'topP',
  minP: 'minP',
  repeatPenalty: 'repeatPenalty',
};

export async function getSamplingParams(): Promise<SamplingParams> {
  const entries = await Promise.all(
    (Object.keys(SAMPLING_KEYS) as (keyof SamplingParams)[]).map(async key => {
      const raw = await getPreference(SAMPLING_KEYS[key]);
      const value = raw !== null ? parseFloat(raw) : DEFAULT_SAMPLING[key];
      return [key, Number.isFinite(value) ? value : DEFAULT_SAMPLING[key]] as const;
    }),
  );
  return Object.fromEntries(entries) as SamplingParams;
}

export async function setSamplingParam<K extends keyof SamplingParams>(
  key: K,
  value: SamplingParams[K],
): Promise<void> {
  await setPreference(SAMPLING_KEYS[key], String(value));
}

// Convenience wrappers for the simple preset picker, which only ever
// touches temperature — avoids every caller needing to know the full
// SamplingParams shape just to read or set one field.
export async function getTemperature(): Promise<number> {
  return (await getSamplingParams()).temperature;
}

export async function setTemperature(value: number): Promise<void> {
  await setSamplingParam('temperature', value);
}

// Mitigates, doesn't eliminate, small-model hallucination (e.g. a 1B model
// confidently inventing a company's founder) — see the Decision Log's D29.
// User-editable in Settings; chatContext.ts is the only reader.
export const DEFAULT_SYSTEM_PROMPT =
  "You are a helpful, honest assistant. When you're not confident about a " +
  'specific fact — a name, date, statistic, or other detail — say so ' +
  "plainly instead of guessing. It's better to say \"I'm not sure\" or " +
  '"I don\'t have reliable information about that" than to state ' +
  'something that might be incorrect.';

const SYSTEM_PROMPT_KEY = 'systemPrompt';

export async function getSystemPrompt(): Promise<string> {
  const value = await getPreference(SYSTEM_PROMPT_KEY);
  return value !== null && value.trim() ? value : DEFAULT_SYSTEM_PROMPT;
}

export async function setSystemPrompt(value: string): Promise<void> {
  await setPreference(SYSTEM_PROMPT_KEY, value);
}

// How many tokens a reply is allowed before it's cut off (decision: bumped
// from 512 to 1024 after real device reports of mid-sentence truncation —
// see llama.ts). User-adjustable in Settings; both llama.ts (as the actual
// n_predict cap) and chatContext.ts (as prompt-budget headroom) read this
// so the two can never drift apart the way the old hardcoded pair did.
export const DEFAULT_MAX_RESPONSE_TOKENS = 1024;

const MAX_RESPONSE_TOKENS_KEY = 'maxResponseTokens';

export async function getMaxResponseTokens(): Promise<number> {
  const value = await getPreference(MAX_RESPONSE_TOKENS_KEY);
  const parsed = value !== null ? parseInt(value, 10) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MAX_RESPONSE_TOKENS;
}

export async function setMaxResponseTokens(value: number): Promise<void> {
  await setPreference(MAX_RESPONSE_TOKENS_KEY, String(Math.round(value)));
}

// 'system' (the default) follows the OS appearance setting via
// useColorScheme(); 'light'/'dark' pins the app regardless of it. Read
// through themePreferenceStore.ts for the reactive, render-safe version of
// this — screens shouldn't await this directly.
export type ThemePreference = 'light' | 'dark' | 'system';

const THEME_PREFERENCE_KEY = 'themePreference';

export async function getThemePreference(): Promise<ThemePreference> {
  const value = await getPreference(THEME_PREFERENCE_KEY);
  return value === 'light' || value === 'dark' ? value : 'system';
}

export async function setThemePreference(value: ThemePreference): Promise<void> {
  await setPreference(THEME_PREFERENCE_KEY, value);
}

// The one configured LAN connection to a Mac running llama-server/Ollama
// (see remoteInference.ts and the remote-inference plan) — null means
// "not configured," which is what lets listAllAvailableModels() know to
// leave the remote entry out of the picker entirely. Kept as a plain
// string (not validated/parsed here) — checkRemoteConnection() is what
// actually verifies it's reachable, not this layer.
const REMOTE_HOST_URL_KEY = 'remoteHostUrl';

export async function getRemoteHostUrl(): Promise<string | null> {
  const value = await getPreference(REMOTE_HOST_URL_KEY);
  // Normalizes "never set" (null from getPreference) and "explicitly
  // cleared" (stored as '', since setPreference always does an
  // INSERT OR REPLACE rather than deleting the row) to the same null
  // result — callers only need to know "is one configured," not why not.
  return value && value.trim() !== '' ? value : null;
}

export async function setRemoteHostUrl(value: string | null): Promise<void> {
  if (value === null || value.trim() === '') {
    await setPreference(REMOTE_HOST_URL_KEY, '');
    return;
  }
  await setPreference(REMOTE_HOST_URL_KEY, value.trim());
}

// A reasonable default for a Mac-hosted model when auto-detection (via
// /props, llama-server only) doesn't return one — real n_ctx varies
// wildly by what the user actually loaded, so this is a starting point
// users can override, not a measured value the way the on-device tiers'
// context sizes are.
export const DEFAULT_REMOTE_CONTEXT_SIZE = 8192;

const REMOTE_CONTEXT_SIZE_KEY = 'remoteContextSize';

export async function getRemoteContextSize(): Promise<number> {
  const value = await getPreference(REMOTE_CONTEXT_SIZE_KEY);
  const parsed = value !== null ? parseInt(value, 10) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_REMOTE_CONTEXT_SIZE;
}

export async function setRemoteContextSize(value: number): Promise<void> {
  await setPreference(REMOTE_CONTEXT_SIZE_KEY, String(Math.round(value)));
}
