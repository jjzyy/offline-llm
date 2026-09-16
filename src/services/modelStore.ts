import RNBlobUtil from 'react-native-blob-util';
import type { FetchBlobResponse, StatefulPromise } from 'react-native-blob-util';
import DeviceInfo from 'react-native-device-info';
import { MODEL_CATALOG, getCatalogEntry } from './modelCatalog';
import type { InstalledModel, ModelCatalogEntry } from '../types';

// react-native-fs has no documented support for React Native's New
// Architecture (this project's RN 0.87 has no legacy bridge to fall back
// on) — its downloadFile() silently never progressed or errored, just sat
// at 0% forever. react-native-blob-util is the actively maintained,
// New-Architecture-compatible replacement, used here for all filesystem
// access to avoid running two overlapping filesystem libraries.
const MODELS_DIR = `${RNBlobUtil.fs.dirs.DocumentDir}/models`;

async function ensureModelsDir(): Promise<void> {
  const exists = await RNBlobUtil.fs.exists(MODELS_DIR);
  if (exists) {
    return;
  }
  try {
    await RNBlobUtil.fs.mkdir(MODELS_DIR);
  } catch (error) {
    // ModelManagerScreen's refresh() calls listInstalledModels() and
    // getTotalStorageUsedBytes() concurrently, and both call this function —
    // on a first-ever launch (nothing created yet) both can see "doesn't
    // exist" before either finishes creating it. Only a real failure if the
    // directory still isn't there once the race resolves.
    const stillMissing = !(await RNBlobUtil.fs.exists(MODELS_DIR));
    if (stillMissing) {
      throw error;
    }
  }
}

function filePathFor(filename: string): string {
  return `${MODELS_DIR}/${filename}`;
}

export async function listInstalledModels(): Promise<InstalledModel[]> {
  await ensureModelsDir();
  const filenames = await RNBlobUtil.fs.ls(MODELS_DIR);
  const installed: InstalledModel[] = [];

  for (const filename of filenames) {
    if (!filename.endsWith('.gguf')) {
      continue;
    }
    const path = filePathFor(filename);
    // Idempotent, so harmless to repeat on every listing — retroactively
    // covers any model that finished downloading before this exclusion
    // existed, without a separate one-time migration step.
    await RNBlobUtil.ios.excludeFromBackupKey(path).catch(() => undefined);
    const stat = await RNBlobUtil.fs.stat(path);
    const catalogEntry = MODEL_CATALOG.find(m => m.filename === filename);
    installed.push({
      id: catalogEntry?.id ?? `custom-${filename}`,
      name: catalogEntry?.name ?? filename.replace(/\.gguf$/, ''),
      tier: catalogEntry?.tier ?? 'custom',
      filePath: path,
      fileSizeBytes: Number(stat.size),
      contextSize: catalogEntry?.contextSize ?? 4096,
    });
  }
  return installed;
}

// Decision D22: total footprint used by installed models, shown in the
// Model Manager alongside per-model size — a documented gap in competing
// apps (MLC Chat users reportedly burn ~10GB on duplicate downloads with no
// in-app guidance preventing it).
export async function getTotalStorageUsedBytes(): Promise<number> {
  const installed = await listInstalledModels();
  return installed.reduce((sum, model) => sum + model.fileSizeBytes, 0);
}

export async function isModelInstalled(filename: string): Promise<boolean> {
  return RNBlobUtil.fs.exists(filePathFor(filename));
}

export type DownloadProgress = {
  bytesWritten: number;
  totalBytes: number;
  fraction: number;
};

export type CancellableDownload = {
  promise: Promise<string>;
  cancel: () => void;
};

// Thrown when a download is stopped by an explicit cancel() call, never for
// a real network/disk failure — downloadQueue.ts checks for this specific
// type to decide whether to show an error alert (real failure) or just
// quietly reset the row (the user asked for this, it's not an error).
export class DownloadCancelledError extends Error {
  constructor() {
    super('Download cancelled');
    this.name = 'DownloadCancelledError';
  }
}

export function downloadModel(
  entry: ModelCatalogEntry,
  onProgress?: (progress: DownloadProgress) => void,
): CancellableDownload {
  const destination = filePathFor(entry.filename);
  const tempDestination = `${destination}.part`;
  let wasCancelled = false;
  let activeTask: StatefulPromise<FetchBlobResponse> | null = null;

  const promise = (async (): Promise<string> => {
    await ensureModelsDir();
    if (wasCancelled) {
      throw new DownloadCancelledError();
    }

    const task = RNBlobUtil.config({
      path: tempDestination,
      overwrite: true,
      timeout: 1800000, // 30 min ceiling for even the largest tier on a slow link
      indicator: true,
      // Deliberately not using IOSBackgroundTask: true — react-native-blob-
      // util's own native background-session delegate is an unfilled stub
      // (never calls the completion handler iOS requires), and there's no
      // AppDelegate hook to relaunch the app after a real termination
      // either. A real fix means patching the library's native code, not
      // flipping this flag — scoped out for now (see the Decision Log).
      // A plain foreground session is enough for what actually needed
      // fixing: the download surviving in-app navigation, which is handled
      // by downloadQueue.ts's module-level state, not by this config.
    }).fetch('GET', entry.downloadUrl);
    activeTask = task;

    task.progress({ interval: 250 }, (received, total) => {
      const receivedNum = Number(received);
      const totalNum = Number(total);
      onProgress?.({
        bytesWritten: receivedNum,
        totalBytes: totalNum,
        fraction: totalNum > 0 ? receivedNum / totalNum : 0,
      });
    });

    let res;
    try {
      res = await task;
    } catch (error) {
      await RNBlobUtil.fs.unlink(tempDestination).catch(() => undefined);
      // Don't try to inspect the native error's shape to detect a cancel —
      // our own flag, set synchronously by cancel() below, is the only
      // reliable signal regardless of exactly how the library surfaces it.
      throw wasCancelled ? new DownloadCancelledError() : error;
    }

    if (wasCancelled) {
      await RNBlobUtil.fs.unlink(tempDestination).catch(() => undefined);
      throw new DownloadCancelledError();
    }

    const status = res.info().status;
    if (status >= 400) {
      await RNBlobUtil.fs.unlink(tempDestination).catch(() => undefined);
      throw new Error(`Download failed with status ${status}`);
    }

    await RNBlobUtil.fs.mv(tempDestination, destination);
    // Model weights are large (up to ~4.7GB) and trivially re-downloadable
    // — backing them up to iCloud would just burn the user's backup quota
    // and slow down every backup for no benefit. (The conversation
    // database doesn't need this: it already lives outside the backed-up
    // Documents directory — see db.ts's `location: 'default'`.)
    await RNBlobUtil.ios.excludeFromBackupKey(destination).catch(() => undefined);
    return destination;
  })();

  const cancel = () => {
    wasCancelled = true;
    activeTask?.cancel();
  };

  return { promise, cancel };
}

export async function deleteModel(filename: string): Promise<void> {
  const path = filePathFor(filename);
  const exists = await RNBlobUtil.fs.exists(path);
  if (exists) {
    await RNBlobUtil.fs.unlink(path);
  }
}

// Backing store for the "delete everything" privacy action (see the Decision
// Log's D31 reframing) — wipes every installed model file in one step rather
// than deleting them one at a time.
export async function deleteAllInstalledModels(): Promise<void> {
  const installed = await listInstalledModels();
  await Promise.all(
    installed.map(async model => {
      const exists = await RNBlobUtil.fs.exists(model.filePath);
      if (exists) {
        await RNBlobUtil.fs.unlink(model.filePath);
      }
    }),
  );
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) {
    return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  }
  if (bytes >= 1024 ** 2) {
    return `${(bytes / 1024 ** 2).toFixed(0)} MB`;
  }
  return `${(bytes / 1024).toFixed(0)} KB`;
}

// Decision D23: a soft RAM warning before letting someone pick a tier likely
// to crash or thermal-throttle their device, rather than letting it fail
// silently later. RAM-driven crashes are the most repeated complaint
// category across every competitor app studied (PocketPal, ChatterUI,
// Private LLM, MLC Chat).
export async function checkRamHeadroom(
  entry: ModelCatalogEntry,
): Promise<{ sufficient: boolean; totalRamGiB: number }> {
  const totalRamBytes = await DeviceInfo.getTotalMemory();
  const totalRamGiB = totalRamBytes / 1024 ** 3;
  return {
    sufficient: totalRamGiB >= entry.minRecommendedRamGiB,
    totalRamGiB,
  };
}

export { getCatalogEntry };
