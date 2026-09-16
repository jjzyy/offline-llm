// Same module-level + useSyncExternalStore pattern as downloadQueue.ts —
// the sidebar's open/closed state needs to be readable and settable from
// any screen (a header button on Chat, a row inside the sidebar itself)
// without threading a prop or a new Context provider through the tree.
type SidebarState = { open: boolean };

let state: SidebarState = { open: false };
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach(listener => listener());
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSnapshot(): SidebarState {
  return state;
}

export function openSidebar(): void {
  state = { open: true };
  emit();
}

export function closeSidebar(): void {
  state = { open: false };
  emit();
}
