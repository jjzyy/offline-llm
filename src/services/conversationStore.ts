import { getDb } from './db';
import type { ChatMessage, ChatRole, Conversation } from '../types';

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function listConversations(): Promise<Conversation[]> {
  const db = await getDb();
  const [result] = await db.executeSql(
    'SELECT * FROM conversations ORDER BY updated_at DESC;',
  );
  const conversations: Conversation[] = [];
  for (let i = 0; i < result.rows.length; i++) {
    const row = result.rows.item(i);
    conversations.push({
      id: row.id,
      title: row.title,
      modelId: row.model_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }
  return conversations;
}

export async function getConversation(
  conversationId: string,
): Promise<Conversation | null> {
  const db = await getDb();
  const [result] = await db.executeSql(
    'SELECT * FROM conversations WHERE id = ?;',
    [conversationId],
  );
  if (result.rows.length === 0) {
    return null;
  }
  const row = result.rows.item(0);
  return {
    id: row.id,
    title: row.title,
    modelId: row.model_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function createConversation(
  modelId: string,
  title = 'New Conversation',
): Promise<Conversation> {
  const db = await getDb();
  const now = Date.now();
  const conversation: Conversation = {
    id: newId(),
    title,
    modelId,
    createdAt: now,
    updatedAt: now,
  };
  await db.executeSql(
    'INSERT INTO conversations (id, title, model_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?);',
    [
      conversation.id,
      conversation.title,
      conversation.modelId,
      conversation.createdAt,
      conversation.updatedAt,
    ],
  );
  return conversation;
}

// A conversation now only gets created once the user actually sends a
// message (see ChatScreen), so titles need to be deduplicated at that
// point instead of just truncating the message text: two different chats
// that both start "Can you help me..." would otherwise be indistinguishable
// in the sidebar. Starts appending at (2), matching the everyday convention
// (a lone "Copy" file vs. "Copy (2)"), not (1).
export async function generateUniqueTitle(baseTitle: string): Promise<string> {
  const existing = await listConversations();
  const existingTitles = new Set(existing.map(c => c.title));
  if (!existingTitles.has(baseTitle)) {
    return baseTitle;
  }
  let suffix = 2;
  while (existingTitles.has(`${baseTitle} (${suffix})`)) {
    suffix++;
  }
  return `${baseTitle} (${suffix})`;
}

export async function renameConversation(
  conversationId: string,
  title: string,
): Promise<void> {
  const db = await getDb();
  await db.executeSql('UPDATE conversations SET title = ? WHERE id = ?;', [
    title,
    conversationId,
  ]);
}

// Used both to replace a blank conversation's model choice (New Chat,
// re-picking after a default-model change) and for mid-conversation model
// switching — updates in place rather than deleting/recreating so an
// existing conversation id (and, in the switch case, its messages) stays
// intact.
export async function setConversationModel(
  conversationId: string,
  modelId: string,
): Promise<void> {
  const db = await getDb();
  await db.executeSql('UPDATE conversations SET model_id = ? WHERE id = ?;', [
    modelId,
    conversationId,
  ]);
}

export async function touchConversation(conversationId: string): Promise<void> {
  const db = await getDb();
  await db.executeSql(
    'UPDATE conversations SET updated_at = ? WHERE id = ?;',
    [Date.now(), conversationId],
  );
}

// Backing store for the "delete everything" privacy action (see the Decision
// Log's D31 reframing) — a single, complete wipe rather than deleting
// conversations one at a time.
export async function deleteAllConversations(): Promise<void> {
  const db = await getDb();
  await db.executeSql('DELETE FROM messages;');
  await db.executeSql('DELETE FROM conversations;');
}

export async function deleteConversation(conversationId: string): Promise<void> {
  const db = await getDb();
  await db.executeSql('DELETE FROM messages WHERE conversation_id = ?;', [
    conversationId,
  ]);
  await db.executeSql('DELETE FROM conversations WHERE id = ?;', [
    conversationId,
  ]);
}

// Paginated (decision D16): callers ask for the most recent `limit` messages,
// then page further back with `beforeId` as they scroll up. Never loads a
// whole conversation's history into memory at once.
export async function getMessages(
  conversationId: string,
  options: { limit?: number; beforeId?: string } = {},
): Promise<ChatMessage[]> {
  const { limit = 30, beforeId } = options;
  const db = await getDb();

  let beforeCreatedAt: number | null = null;
  if (beforeId) {
    const [beforeResult] = await db.executeSql(
      'SELECT created_at FROM messages WHERE id = ?;',
      [beforeId],
    );
    if (beforeResult.rows.length > 0) {
      beforeCreatedAt = beforeResult.rows.item(0).created_at;
    }
  }

  const query = beforeCreatedAt
    ? 'SELECT * FROM messages WHERE conversation_id = ? AND created_at < ? ORDER BY created_at DESC LIMIT ?;'
    : 'SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT ?;';
  const params = beforeCreatedAt
    ? [conversationId, beforeCreatedAt, limit]
    : [conversationId, limit];

  const [result] = await db.executeSql(query, params);
  const messages: ChatMessage[] = [];
  for (let i = 0; i < result.rows.length; i++) {
    const row = result.rows.item(i);
    messages.push({
      id: row.id,
      conversationId: row.conversation_id,
      role: row.role,
      content: row.content,
      createdAt: row.created_at,
    });
  }
  // Rows come back newest-first (for LIMIT to grab the tail); flip to
  // chronological order for display.
  return messages.reverse();
}

export async function appendMessage(
  conversationId: string,
  role: ChatRole,
  content: string,
): Promise<ChatMessage> {
  const db = await getDb();
  const message: ChatMessage = {
    id: newId(),
    conversationId,
    role,
    content,
    createdAt: Date.now(),
  };
  await db.executeSql(
    'INSERT INTO messages (id, conversation_id, role, content, created_at) VALUES (?, ?, ?, ?, ?);',
    [message.id, message.conversationId, message.role, message.content, message.createdAt],
  );
  await touchConversation(conversationId);
  return message;
}

export async function updateMessageContent(
  messageId: string,
  content: string,
): Promise<void> {
  const db = await getDb();
  await db.executeSql('UPDATE messages SET content = ? WHERE id = ?;', [
    content,
    messageId,
  ]);
}

// Used by "edit a sent message": once a past user message changes, every
// reply that followed it was responding to the old text and no longer makes
// sense — drop them rather than leaving a stale reply attached above an
// edited question.
export async function deleteMessagesAfter(
  conversationId: string,
  messageId: string,
): Promise<void> {
  const db = await getDb();
  const [result] = await db.executeSql(
    'SELECT created_at FROM messages WHERE id = ?;',
    [messageId],
  );
  if (result.rows.length === 0) {
    return;
  }
  const createdAt = result.rows.item(0).created_at;
  await db.executeSql(
    'DELETE FROM messages WHERE conversation_id = ? AND created_at > ?;',
    [conversationId, createdAt],
  );
}

// All history a conversation actually has, oldest-first — used only to build
// the live model prompt (see chatContext.ts), never for the scrollback UI,
// which stays paginated via getMessages above.
export async function getAllMessagesForPrompt(
  conversationId: string,
): Promise<ChatMessage[]> {
  const db = await getDb();
  const [result] = await db.executeSql(
    'SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC;',
    [conversationId],
  );
  const messages: ChatMessage[] = [];
  for (let i = 0; i < result.rows.length; i++) {
    const row = result.rows.item(i);
    messages.push({
      id: row.id,
      conversationId: row.conversation_id,
      role: row.role,
      content: row.content,
      createdAt: row.created_at,
    });
  }
  return messages;
}
