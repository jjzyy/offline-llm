export type ModelTier = 'fast' | 'balanced' | 'best';

export type ModelCatalogEntry = {
  id: string;
  tier: ModelTier;
  tierLabel: string;
  name: string;
  tradeoff: string;
  filename: string;
  downloadUrl: string;
  approxSizeBytes: number;
  contextSize: number;
  minRecommendedRamGiB: number;
};

export type InstalledModel = {
  id: string;
  name: string;
  tier: ModelTier | 'custom';
  filePath: string;
  fileSizeBytes: number;
  contextSize: number;
};

export type ChatRole = 'user' | 'assistant';

export type ChatMessage = {
  id: string;
  conversationId: string;
  role: ChatRole;
  content: string;
  createdAt: number;
};

export type Conversation = {
  id: string;
  title: string;
  modelId: string;
  createdAt: number;
  updatedAt: number;
};

export type RootStackParamList = {
  ConversationList: undefined;
  ModelManager: { selectFor?: 'newConversation' } | undefined;
  Chat: { conversationId: string };
};
