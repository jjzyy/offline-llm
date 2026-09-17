// Same module-level + useSyncExternalStore pattern as sidebarStore.ts. The
// persisted value lives in SQLite (preferences.ts), which is async, but
// useTheme() needs a synchronous read on every render — this caches the
// loaded value in memory and notifies subscribers on change, same shape as
// downloadQueue.ts.
import { getThemePreference, setThemePreference as persistThemePreference, type ThemePreference } from './preferences';

let preference: ThemePreference = 'system';
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach(listener => listener());
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSnapshot(): ThemePreference {
  return preference;
}

// Loads the persisted choice once at app startup (see App.tsx) so the
// stored preference is reflected as soon as it resolves, rather than
// staying stuck on the 'system' default for the life of the app.
export async function initThemePreference(): Promise<void> {
  const stored = await getThemePreference();
  if (stored !== preference) {
    preference = stored;
    emit();
  }
}

export function setThemePreference(value: ThemePreference): void {
  preference = value;
  emit();
  persistThemePreference(value);
}
