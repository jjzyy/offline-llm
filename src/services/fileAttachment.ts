import { errorCodes, isErrorWithCode, pick } from '@react-native-documents/picker';
import RNBlobUtil from 'react-native-blob-util';

export type AttachedFile = {
  name: string;
  content: string;
  truncated: boolean;
};

// Caps a single attachment well under even the smallest context tier
// (2048 tokens) on its own — ~4 characters/token is a common rough
// estimate for English text, so 6000 chars is ~1500 tokens, leaving room
// for the system prompt, the rest of the conversation, and the response
// budget. The alternative (no cap) would let one large file silently blow
// the entire context on the first message.
const MAX_ATTACHMENT_CHARS = 6000;

// 'public.text' (not the narrower 'public.plain-text') so this also picks
// up .md, .csv, .json and similar — anything the system considers a
// textual document, not binary formats like images/PDF/docx that this
// v1 can't extract text from.
const TEXT_UTI = 'public.text';

// Returns null when the user cancels the picker — a normal, silent no-op,
// not an error to surface.
export async function pickTextFile(): Promise<AttachedFile | null> {
  let results;
  try {
    results = await pick({ type: [TEXT_UTI], mode: 'import' });
  } catch (error) {
    if (isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED) {
      return null;
    }
    throw error;
  }

  const file = results[0];
  const path = file.uri.startsWith('file://') ? file.uri.slice('file://'.length) : file.uri;
  const raw: string = await RNBlobUtil.fs.readFile(path, 'utf8');
  const truncated = raw.length > MAX_ATTACHMENT_CHARS;

  return {
    name: file.name ?? 'attachment.txt',
    content: truncated ? raw.slice(0, MAX_ATTACHMENT_CHARS) : raw,
    truncated,
  };
}

// Folded into the user's message content (not a separate message role) so
// it participates in normal token counting and sliding-window pruning
// like any other turn, without chatContext.ts needing to know attachments
// exist at all.
export function formatAttachmentForPrompt(file: AttachedFile): string {
  const truncationNote = file.truncated ? '\n[Attachment truncated — file was longer than this]' : '';
  return `--- Attached file: ${file.name} ---\n${file.content}${truncationNote}\n--- End of attached file ---\n\n`;
}
