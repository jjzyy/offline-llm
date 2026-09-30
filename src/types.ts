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

// 'remote' represents the single configured LAN connection to a Mac
// running llama-server/Ollama (see remoteInference.ts) — synthesized as
// an InstalledModel-shaped entry by listAllAvailableModels() rather than
// living in a parallel type, so SwitchModelScreen and pickedModel.ts need
// no changes to pick it like any other model. filePath is meaningless for
// a remote entry (kept as '' — never read, since every call site branches
// on tier === 'remote' before touching it); remoteUrl carries the actual
// address instead.
export type InstalledModel = {
  id: string;
  name: string;
  tier: ModelTier | 'custom' | 'remote';
  filePath: string;
  fileSizeBytes: number;
  contextSize: number;
  remoteUrl?: string;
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
  ModelManager: undefined;
  // No conversationId: the "New Chat" landing view — nothing is persisted
  // until the first message is actually sent (see ChatScreen). A model
  // choice made on SwitchModelScreen comes back via pickedModel.ts, not a
  // route param — see that file for why.
  Chat: { conversationId?: string };
  // conversationId omitted in the same "New Chat" case above — there's
  // nothing to persist a switch against yet, so the picker just hands its
  // choice back via pickedModel.ts instead of writing to a row.
  SwitchModel: { conversationId?: string; currentModelId: string };
  Settings: undefined;
  About: undefined;
  AdvancedSettings: undefined;
  AllChats: undefined;
};
