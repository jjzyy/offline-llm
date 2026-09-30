import type { RNLlamaOAICompatibleMessage } from 'llama.rn';
import type { ChatMessage } from '../types';

const SAFETY_MARGIN_TOKENS = 64;

export type PromptBuildResult = {
  messages: RNLlamaOAICompatibleMessage[];
  prunedCount: number;
  usageFraction: number;
};

export type TokenCounter = (text: string) => Promise<number>;

// Decision D10: on overflow, prune the oldest *complete* messages — never
// truncate mid-message. Walking backward from the newest message and
// stopping as soon as the budget is spent means this only ever costs work
// proportional to what actually fits in the window, not to the size of the
// whole conversation on disk.
//
// systemPrompt and maxResponseTokens come from preferences.ts (both are
// user-editable in Settings now) rather than being hardcoded here, so the
// budget math always reflects whatever's actually about to be sent.
//
// countTokens is now a parameter rather than an import from llama.ts —
// the remote-inference feature needs this same pruning logic to work
// against a Mac-hosted model too, whose token count comes from
// remoteInference.ts's countRemoteTokens (a best-effort approximation)
// instead of the on-device tokenizer. The caller (ChatScreen.tsx) decides
// which one applies based on which model is actually active.
export async function buildPromptMessages(
  allMessages: ChatMessage[],
  contextSize: number,
  systemPrompt: string,
  maxResponseTokens: number,
  countTokens: TokenCounter,
): Promise<PromptBuildResult> {
  const systemTokens = await countTokens(systemPrompt);
  const budget = contextSize - maxResponseTokens - SAFETY_MARGIN_TOKENS - systemTokens;

  const included: ChatMessage[] = [];
  let tokensUsed = 0;

  for (let i = allMessages.length - 1; i >= 0; i--) {
    const message = allMessages[i];
    const messageTokens = await countTokens(message.content);
    if (tokensUsed + messageTokens > budget && included.length > 0) {
      break;
    }
    included.unshift(message);
    tokensUsed += messageTokens;
  }

  return {
    messages: [
      { role: 'system', content: systemPrompt },
      ...included.map(m => ({ role: m.role, content: m.content })),
    ],
    prunedCount: allMessages.length - included.length,
    usageFraction: Math.min(1, tokensUsed / budget),
  };
}
