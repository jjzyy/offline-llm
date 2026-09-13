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

export async function touchConversation(conversationId: string): Promise<void> {
  const db = await getDb();
  await db.executeSql(
    'UPDATE conversations SET updated_at = ? WHERE id = ?;',
    [Date.now(), conversationId],
  );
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
