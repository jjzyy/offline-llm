import { listInstalledModels } from './modelStore';
import { getRemoteContextSize, getRemoteHostUrl } from './preferences';
import type { InstalledModel } from '../types';

export const REMOTE_MODEL_ID = 'remote-mac';

// Everything a chat can actually be pointed at: the locally-downloaded
// models (unchanged, straight from modelStore.ts) plus the one configured
// remote connection, synthesized as an InstalledModel-shaped entry so
// SwitchModelScreen, pickedModel.ts, and ChatScreen's own model-loading
// effects can all treat it as just another pickable model rather than
// needing a parallel code path. Deliberately doesn't touch modelStore.ts's
// on-disk logic at all — this only adds to what it already returns.
export async function listAllAvailableModels(): Promise<InstalledModel[]> {
  const [installed, remoteUrl] = await Promise.all([listInstalledModels(), getRemoteHostUrl()]);
  if (!remoteUrl) {
    return installed;
  }

  const contextSize = await getRemoteContextSize();
  const remoteEntry: InstalledModel = {
    id: REMOTE_MODEL_ID,
    name: 'Mac (remote)',
    tier: 'remote',
    filePath: '',
    fileSizeBytes: 0,
    contextSize,
    remoteUrl,
  };
  return [...installed, remoteEntry];
}
