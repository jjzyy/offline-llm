import React, { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Alert, FlatList, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { MODEL_CATALOG } from '../services/modelCatalog';
import {
  checkRamHeadroom,
  deleteModel,
  formatBytes,
  getTotalStorageUsedBytes,
  listInstalledModels,
} from '../services/modelStore';
import {
  cancelActive,
  cancelQueued,
  clearLastError,
  enqueueDownload,
  getSnapshot,
  subscribe,
} from '../services/downloadQueue';
import { getDefaultModelId, setDefaultModelId } from '../services/preferences';
import { ModelListItem } from '../components/ModelListItem';
import { useTheme } from '../theme/useTheme';
import type { ThemeColors } from '../theme/colors';
import type { InstalledModel, ModelCatalogEntry } from '../types';

// Downloading, deleting, and picking a default model live here. Starting a
// new conversation does not — "New Chat" always starts from the default
// model, with switching (before or after the first message) handled from
// within Chat itself, not by browsing the catalog here.
export function ModelManagerScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [installed, setInstalled] = useState<InstalledModel[]>([]);
  const [totalStorageBytes, setTotalStorageBytes] = useState(0);
  const [defaultModelId, setDefaultModelIdState] = useState<string | null>(null);

  // Module-level state (see downloadQueue.ts) — this is what makes progress
  // survive leaving and returning to this screen, instead of resetting to
  // "not downloading" every time the component remounts.
  const queue = useSyncExternalStore(subscribe, getSnapshot);

  const refresh = useCallback(async () => {
    const [models, total, defaultId] = await Promise.all([
      listInstalledModels(),
      getTotalStorageUsedBytes(),
      getDefaultModelId(),
    ]);
    setInstalled(models);
    setTotalStorageBytes(total);
    setDefaultModelIdState(defaultId);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Re-check installed models whenever the active download changes — this
  // fires both when one starts (clearing any stale "installed" state isn't
  // needed, but doesn't hurt) and, more importantly, when one finishes and
  // activeId flips back to null.
  useEffect(() => {
    refresh();
  }, [queue.activeId, refresh]);

  useEffect(() => {
    if (queue.lastError) {
      Alert.alert(
        'Download failed',
        queue.lastError.message || 'Please check your connection and try again.',
      );
      clearLastError();
    }
  }, [queue.lastError]);

  const isInstalled = (entry: ModelCatalogEntry) =>
    installed.some(m => m.id === entry.id);

  const handleDownload = useCallback(async (entry: ModelCatalogEntry) => {
    const { sufficient, totalRamGiB } = await checkRamHeadroom(entry);
    if (sufficient) {
      enqueueDownload(entry);
      return;
    }
    Alert.alert(
      'This device may struggle',
      `${entry.name} is recommended for devices with at least ${entry.minRecommendedRamGiB} GB of RAM. This device has about ${totalRamGiB.toFixed(1)} GB, so it may run slowly, crash, or thermal-throttle. Download anyway?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Download anyway', onPress: () => enqueueDownload(entry) },
      ],
    );
  }, []);

  const handleCancelActive = useCallback((entry: ModelCatalogEntry) => {
    Alert.alert(
      'Cancel download',
      `Cancel downloading ${entry.name}? You'll lose progress and need to start over.`,
      [
        { text: 'Keep downloading', style: 'cancel' },
        { text: 'Cancel download', style: 'destructive', onPress: () => cancelActive() },
      ],
    );
  }, []);

  const handleDelete = useCallback(
    (entry: ModelCatalogEntry) => {
      Alert.alert('Delete model', `Remove ${entry.name} from this device?`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await deleteModel(entry.filename);
            await refresh();
          },
        },
      ]);
    },
    [refresh],
  );

  const handleSetDefault = useCallback(
    async (entry: ModelCatalogEntry) => {
      await setDefaultModelId(entry.id);
      setDefaultModelIdState(entry.id);
    },
    [],
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.storageBanner}>
        <Text style={styles.storageText}>
          {installed.length} model{installed.length === 1 ? '' : 's'} installed ·{' '}
          {formatBytes(totalStorageBytes)} used
        </Text>
      </View>
      <FlatList
        data={MODEL_CATALOG}
        keyExtractor={item => item.id}
        renderItem={({ item }) => (
          <ModelListItem
            entry={item}
            installed={isInstalled(item)}
            active={queue.activeId === item.id}
            queued={queue.queuedIds.includes(item.id)}
            progressFraction={queue.activeId === item.id ? queue.activeProgress : 0}
            isDefault={item.id === defaultModelId}
            onDownload={() => handleDownload(item)}
            onDelete={() => handleDelete(item)}
            onCancelActive={() => handleCancelActive(item)}
            onCancelQueued={() => cancelQueued(item.id)}
            onSetDefault={() => handleSetDefault(item)}
          />
        )}
        contentContainerStyle={styles.listContent}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    storageBanner: {
      paddingVertical: 10,
      paddingHorizontal: 16,
      backgroundColor: colors.surface,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    storageText: {
      fontSize: 13,
      color: colors.textSecondary,
    },
    listContent: {
      paddingVertical: 8,
    },
  });
