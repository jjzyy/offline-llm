import type { RNLlamaOAICompatibleMessage } from 'llama.rn';
import { countTokens, RESPONSE_RESERVE_TOKENS } from './llama';
import type { ChatMessage } from '../types';

const SAFETY_MARGIN_TOKENS = 64;

// Mitigates, doesn't eliminate, small-model hallucination (e.g. a 1B model
// confidently inventing a company's founder). This is an inherent property
// of running a model this size on-device (see D06's tradeoff copy for each
// tier) — explicit honesty instructions measurably reduce confident
// fabrication, paired with a lower temperature in llama.ts, but neither
// makes a small model actually know things it wasn't trained on.
const SYSTEM_PROMPT =
  "You are a helpful, honest assistant. When you're not confident about a " +
  'specific fact — a name, date, statistic, or other detail — say so ' +
  "plainly instead of guessing. It's better to say \"I'm not sure\" or " +
  '"I don\'t have reliable information about that" than to state ' +
  'something that might be incorrect.';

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
  const systemTokens = await countTokens(SYSTEM_PROMPT);
  const budget = contextSize - RESPONSE_RESERVE_TOKENS - SAFETY_MARGIN_TOKENS - systemTokens;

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
      { role: 'system', content: SYSTEM_PROMPT },
      ...included.map(m => ({ role: m.role, content: m.content })),
    ],
    prunedCount: allMessages.length - included.length,
    usageFraction: Math.min(1, tokensUsed / budget),
  };
}
