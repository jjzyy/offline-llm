import RNFS from 'react-native-fs';
import DeviceInfo from 'react-native-device-info';
import { MODEL_CATALOG, getCatalogEntry } from './modelCatalog';
import type { InstalledModel, ModelCatalogEntry } from '../types';

const MODELS_DIR = `${RNFS.DocumentDirectoryPath}/models`;

async function ensureModelsDir(): Promise<void> {
  const exists = await RNFS.exists(MODELS_DIR);
  if (!exists) {
    await RNFS.mkdir(MODELS_DIR);
  }
}

function filePathFor(filename: string): string {
  return `${MODELS_DIR}/${filename}`;
}

export async function listInstalledModels(): Promise<InstalledModel[]> {
  await ensureModelsDir();
  const entries = await RNFS.readDir(MODELS_DIR);
  const installed: InstalledModel[] = [];

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.gguf')) {
      continue;
    }
    const catalogEntry = MODEL_CATALOG.find(m => m.filename === entry.name);
    installed.push({
      id: catalogEntry?.id ?? `custom-${entry.name}`,
      name: catalogEntry?.name ?? entry.name.replace(/\.gguf$/, ''),
      tier: catalogEntry?.tier ?? 'custom',
      filePath: entry.path,
      fileSizeBytes: entry.size,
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
  return RNFS.exists(filePathFor(filename));
}

export type DownloadProgress = {
  bytesWritten: number;
  totalBytes: number;
  fraction: number;
};

export async function downloadModel(
  entry: ModelCatalogEntry,
  onProgress?: (progress: DownloadProgress) => void,
): Promise<string> {
  await ensureModelsDir();
  const destination = filePathFor(entry.filename);
  const tempDestination = `${destination}.part`;

  const { promise } = RNFS.downloadFile({
    fromUrl: entry.downloadUrl,
    toFile: tempDestination,
    background: true,
    discretionary: false,
    progressDivider: 2,
    progress: res => {
      onProgress?.({
        bytesWritten: res.bytesWritten,
        totalBytes: res.contentLength,
        fraction: res.contentLength > 0 ? res.bytesWritten / res.contentLength : 0,
      });
    },
  });

  const result = await promise;
  if (result.statusCode && result.statusCode >= 400) {
    await RNFS.unlink(tempDestination).catch(() => undefined);
    throw new Error(`Download failed with status ${result.statusCode}`);
  }

  await RNFS.moveFile(tempDestination, destination);
  return destination;
}

export async function deleteModel(filename: string): Promise<void> {
  const path = filePathFor(filename);
  const exists = await RNFS.exists(path);
  if (exists) {
    await RNFS.unlink(path);
  }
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
