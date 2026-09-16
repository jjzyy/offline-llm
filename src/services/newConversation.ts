import { listInstalledModels } from './modelStore';
import { getDefaultModelId } from './preferences';
import type { InstalledModel } from '../types';

// Used by ChatScreen's "New Chat" landing state (every app launch, and
// whenever the sidebar's New Chat button resets back to it) to answer
// "which model should a fresh conversation use" — whatever's marked
// default in Model Manager, falling back to whatever's installed. Returns
// null when nothing is installed at all, which the caller handles by
// sending the user to Model Manager instead.
export async function pickModelForNewConversation(): Promise<InstalledModel | null> {
  const installed = await listInstalledModels();
  if (installed.length === 0) {
    return null;
  }
  const defaultModelId = await getDefaultModelId();
  return installed.find(m => m.id === defaultModelId) ?? installed[0];
}
