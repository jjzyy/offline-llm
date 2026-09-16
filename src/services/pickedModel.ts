// A one-shot hand-off from SwitchModelScreen back to Chat, used instead of
// route params. Passing the pick via navigate({name:'Chat', params, merge:
// true}) looked right but wasn't reliable — it could push a fresh Chat
// screen instance rather than actually returning to the existing one
// (wrong animation direction, and for a real conversation, the fresh
// instance had no conversationId at all — the exact "starts a brand new
// conversation" bug this replaced). navigation.goBack() is unambiguous: it
// always returns to the exact existing screen instance, preserving all its
// state, with the correct back-navigation animation.
type PickedModel = { modelId: string; modelName: string };

let pending: PickedModel | null = null;

export function setPendingPickedModel(modelId: string, modelName: string): void {
  pending = { modelId, modelName };
}

// Non-destructive — Chat calls this during render to decide whether to show
// a "switching" loading state immediately, before its focus effect (which
// does the actual work and clears this) has even run.
export function peekPendingPickedModel(): PickedModel | null {
  return pending;
}

export function clearPendingPickedModel(): void {
  pending = null;
}
