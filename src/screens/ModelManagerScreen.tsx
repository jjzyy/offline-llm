import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import {
  Alert,
  FlatList,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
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
import { createConversation } from '../services/conversationStore';
import { ModelListItem } from '../components/ModelListItem';
import type { InstalledModel, ModelCatalogEntry, RootStackParamList } from '../types';

type Navigation = NativeStackNavigationProp<RootStackParamList, 'ModelManager'>;

export function ModelManagerScreen() {
  const navigation = useNavigation<Navigation>();
  const [installed, setInstalled] = useState<InstalledModel[]>([]);
  const [totalStorageBytes, setTotalStorageBytes] = useState(0);

  // Module-level state (see downloadQueue.ts) — this is what makes progress
  // survive leaving and returning to this screen, instead of resetting to
  // "not downloading" every time the component remounts.
  const queue = useSyncExternalStore(subscribe, getSnapshot);

  const refresh = useCallback(async () => {
    const [models, total] = await Promise.all([
      listInstalledModels(),
      getTotalStorageUsedBytes(),
    ]);
    setInstalled(models);
    setTotalStorageBytes(total);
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

  const handleSelect = useCallback(
    async (entry: ModelCatalogEntry) => {
      const conversation = await createConversation(entry.id);
      navigation.replace('Chat', { conversationId: conversation.id });
    },
    [navigation],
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
            onDownload={() => handleDownload(item)}
            onDelete={() => handleDelete(item)}
            onSelect={() => handleSelect(item)}
            onCancelActive={() => handleCancelActive(item)}
            onCancelQueued={() => cancelQueued(item.id)}
          />
        )}
        contentContainerStyle={styles.listContent}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F3F4F6',
  },
  storageBanner: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E7EB',
  },
  storageText: {
    fontSize: 13,
    color: '#6B7280',
  },
  listContent: {
    paddingVertical: 8,
  },
});
