import type { RNLlamaOAICompatibleMessage } from 'llama.rn';
import { countTokens } from './llama';
import type { ChatMessage } from '../types';

// Reserved so a reply always has room to be generated, and so we never sit
// exactly at the model's hard limit.
const RESPONSE_RESERVE_TOKENS = 512;
const SAFETY_MARGIN_TOKENS = 64;

export type PromptBuildResult = {
  messages: RNLlamaOAICompatibleMessage[];
  prunedCount: number;
  usageFraction: number;
};

// Decision D10: on overflow, prune the oldest *complete* messages — never
// truncate mid-message. Walking backward from the newest message and
// stopping as soon as the budget is spent means this only ever costs work
// proportional to what actually fits in the window, not to the size of the
// whole conversation on disk.
export async function buildPromptMessages(
  allMessages: ChatMessage[],
  contextSize: number,
): Promise<PromptBuildResult> {
  const budget = contextSize - RESPONSE_RESERVE_TOKENS - SAFETY_MARGIN_TOKENS;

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
    messages: included.map(m => ({ role: m.role, content: m.content })),
    prunedCount: allMessages.length - included.length,
    usageFraction: Math.min(1, tokensUsed / budget),
  };
}
