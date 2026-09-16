import SQLite from 'react-native-sqlite-storage';

SQLite.enablePromise(true);

// SQLite, not AsyncStorage (decision D15): each message is its own indexed
// row, so reading/writing a conversation never costs more than what that
// conversation actually touches, regardless of how much history exists
// elsewhere in the app.
let dbInstance: SQLite.SQLiteDatabase | null = null;

export async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) {
    return dbInstance;
  }

  const db = await SQLite.openDatabase({
    name: 'offline-llm.db',
    location: 'default',
  });

  await db.executeSql(`
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      model_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  await db.executeSql(`
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY NOT NULL,
      conversation_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE CASCADE
    );
  `);

  await db.executeSql(`
    CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
    ON messages (conversation_id, created_at);
  `);

  // Small scalar app settings (default model, sampling temperature, ...) —
  // a plain key/value table rather than a new storage library, since D15
  // already settled on SQLite here and none of these values are large
  // enough to need anything more structured.
  await db.executeSql(`
    CREATE TABLE IF NOT EXISTS preferences (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);

  dbInstance = db;
  return db;
}
