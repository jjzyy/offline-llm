import { errorCodes, isErrorWithCode, pick, types } from '@react-native-documents/picker';
import RNBlobUtil from 'react-native-blob-util';
import { PDFText } from 'react-native-pdf-jsi';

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
// textual document. types.pdf is handled separately below, through real
// PDF text extraction rather than being read as raw bytes.
const TEXT_UTI = 'public.text';

function toAttachedFile(name: string, raw: string): AttachedFile {
  const truncated = raw.length > MAX_ATTACHMENT_CHARS;
  return {
    name,
    content: truncated ? raw.slice(0, MAX_ATTACHMENT_CHARS) : raw,
    truncated,
  };
}

// Returns null when the user cancels the picker — a normal, silent no-op,
// not an error to surface.
export async function pickAttachmentFile(): Promise<AttachedFile | null> {
  let results;
  try {
    results = await pick({ type: [TEXT_UTI, types.pdf], mode: 'import' });
  } catch (error) {
    if (isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED) {
      return null;
    }
    throw error;
  }

  const file = results[0];
  const name = file.name ?? 'attachment';
  const path = file.uri.startsWith('file://') ? file.uri.slice('file://'.length) : file.uri;
  const isPdf = file.type === 'application/pdf' || name.toLowerCase().endsWith('.pdf');

  if (isPdf) {
    // 'auto' reads the PDF's real text layer where one exists and falls
    // back to on-device OCR (iOS Vision, linked in the pod itself — no
    // network call, same "never leaves the device" guarantee as the rest
    // of this app) for scanned/image-only pages.
    const { fullText } = await PDFText.extract(path, { mode: 'auto' });
    if (!fullText.trim()) {
      throw new Error("Couldn't find any readable text in this PDF.");
    }
    return toAttachedFile(name, fullText);
  }

  const raw: string = await RNBlobUtil.fs.readFile(path, 'utf8');
  return toAttachedFile(name, raw);
}

// Folded into the user's message content (not a separate message role) so
// it participates in normal token counting and sliding-window pruning
// like any other turn, without chatContext.ts needing to know attachments
// exist at all.
//
// The explicit "you have direct access... this is not a hypothetical"
// framing matters more than it looks: a plain labeled block with no
// instruction left smaller models (confirmed on Balanced, ~3B) defaulting
// to a trained "I can't read files" refusal even though the real text was
// sitting right there in context — the model wasn't losing the content,
// it was pattern-matching the user's question to a memorized response
// instead of grounding itself in what actually preceded it.
export function formatAttachmentForPrompt(file: AttachedFile): string {
  const truncationNote = file.truncated
    ? ' (Note: this file was longer than fit here, so it has been truncated.)'
    : '';
  return (
    `You have direct access to the full text of a file the user just attached — it has already been extracted and is included below. This is not a hypothetical or a description; treat the text between the markers as real, readable content you can quote from and answer questions about.${truncationNote}\n` +
    `--- Attached file: ${file.name} ---\n${file.content}\n--- End of attached file ---\n\n`
  );
}
