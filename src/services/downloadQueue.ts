import { downloadModel, DownloadCancelledError } from './modelStore';
import type { ModelCatalogEntry } from '../types';

// Module-level state, not React state — this is what makes a download
// survive navigating away from the Model Manager screen (whose local state
// used to own this and got destroyed on unmount, silently orphaning the
// download from the UI's perspective) and, separately, what lets any
// mounted screen (Model Manager, Conversations) read the same live
// progress via useSyncExternalStore.
export type QueueState = {
  activeId: string | null;
  activeName: string | null;
  activeProgress: number;
  queuedIds: string[];
  lastError: { id: string; message: string } | null;
};

let state: QueueState = {
  activeId: null,
  activeName: null,
  activeProgress: 0,
  queuedIds: [],
  lastError: null,
};

const listeners = new Set<() => void>();
const entriesById = new Map<string, ModelCatalogEntry>();
const cancelHandlers = new Map<string, () => void>();

function setState(patch: Partial<QueueState>): void {
  state = { ...state, ...patch };
  listeners.forEach(listener => listener());
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSnapshot(): QueueState {
  return state;
}

// Sequential, not concurrent (deliberate choice — see Decision Log): a
// second enqueue for a model that's already active or already queued is a
// no-op rather than a duplicate, which is what previously let two
// downloads race to write the same temp file.
export function enqueueDownload(entry: ModelCatalogEntry): void {
  if (state.activeId === entry.id || state.queuedIds.includes(entry.id)) {
    return;
  }
  entriesById.set(entry.id, entry);
  setState({ queuedIds: [...state.queuedIds, entry.id] });
  processQueue();
}

// Queued items haven't started — nothing to lose, so this is instant, no
// confirmation needed (the UI enforces that policy, not this module).
export function cancelQueued(modelId: string): void {
  setState({ queuedIds: state.queuedIds.filter(id => id !== modelId) });
}

// The active download has real progress to lose — the UI is expected to
// confirm before calling this.
export function cancelActive(): void {
  if (state.activeId) {
    cancelHandlers.get(state.activeId)?.();
  }
}

export function clearLastError(): void {
  setState({ lastError: null });
}

function processQueue(): void {
  if (state.activeId || state.queuedIds.length === 0) {
    return;
  }
  const nextId = state.queuedIds[0];
  const entry = entriesById.get(nextId);
  const remainingQueue = state.queuedIds.slice(1);
  if (!entry) {
    setState({ queuedIds: remainingQueue });
    processQueue();
    return;
  }

  setState({
    activeId: nextId,
    activeName: entry.name,
    activeProgress: 0,
    queuedIds: remainingQueue,
  });

  const { promise, cancel } = downloadModel(entry, progress => {
    setState({ activeProgress: progress.fraction });
  });
  cancelHandlers.set(nextId, cancel);

  promise
    .then(() => {
      cancelHandlers.delete(nextId);
      setState({ activeId: null, activeName: null, activeProgress: 0 });
      processQueue();
    })
    .catch(error => {
      cancelHandlers.delete(nextId);
      const isCancel = error instanceof DownloadCancelledError;
      setState({
        activeId: null,
        activeName: null,
        activeProgress: 0,
        lastError: isCancel
          ? null
          : { id: nextId, message: error instanceof Error ? error.message : 'Download failed' },
      });
      processQueue();
    });
}
