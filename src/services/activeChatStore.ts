// Same module-level + useSyncExternalStore pattern as sidebarStore.ts.
// Exists so Sidebar can tell whether the currently-mounted Chat screen is
// still the blank "New Chat" landing view, WITHOUT reading route params —
// an earlier version read `getCurrentRoute().params.conversationId` for
// this, which goes stale the moment a "New Chat" becomes a real
// conversation (ChatScreen deliberately never writes that back into route
// params — see its routeConversationId comment). ChatScreen instead pushes
// its live conversationId-null state here directly.
type ActiveChatState = { isBlankNewChat: boolean };

// Matches the app's actual default launch state (Chat, no conversationId)
// so this is already correct before ChatScreen's own effect has run once.
let state: ActiveChatState = { isBlankNewChat: true };
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach(listener => listener());
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSnapshot(): ActiveChatState {
  return state;
}

export function setBlankNewChat(isBlank: boolean): void {
  if (state.isBlankNewChat === isBlank) {
    return;
  }
  state = { isBlankNewChat: isBlank };
  emit();
}
