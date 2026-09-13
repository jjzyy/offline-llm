import React, { useCallback, useEffect, useState } from 'react';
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
  downloadModel,
  formatBytes,
  getTotalStorageUsedBytes,
  listInstalledModels,
} from '../services/modelStore';
import { createConversation } from '../services/conversationStore';
import { ModelListItem } from '../components/ModelListItem';
import type { InstalledModel, ModelCatalogEntry, RootStackParamList } from '../types';

type Navigation = NativeStackNavigationProp<RootStackParamList, 'ModelManager'>;

export function ModelManagerScreen() {
  const navigation = useNavigation<Navigation>();
  const [installed, setInstalled] = useState<InstalledModel[]>([]);
  const [totalStorageBytes, setTotalStorageBytes] = useState(0);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [progressFraction, setProgressFraction] = useState(0);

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

  const isInstalled = (entry: ModelCatalogEntry) =>
    installed.some(m => m.id === entry.id);

  const startDownload = useCallback(
    async (entry: ModelCatalogEntry) => {
      setDownloadingId(entry.id);
      setProgressFraction(0);
      try {
        await downloadModel(entry, progress => setProgressFraction(progress.fraction));
        await refresh();
      } catch (error) {
        Alert.alert(
          'Download failed',
          error instanceof Error ? error.message : 'Please check your connection and try again.',
        );
      } finally {
        setDownloadingId(null);
      }
    },
    [refresh],
  );

  const handleDownload = useCallback(
    async (entry: ModelCatalogEntry) => {
      const { sufficient, totalRamGiB } = await checkRamHeadroom(entry);
      if (sufficient) {
        startDownload(entry);
        return;
      }
      Alert.alert(
        'This device may struggle',
        `${entry.name} is recommended for devices with at least ${entry.minRecommendedRamGiB} GB of RAM. This device has about ${totalRamGiB.toFixed(1)} GB, so it may run slowly, crash, or thermal-throttle. Download anyway?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Download anyway', onPress: () => startDownload(entry) },
        ],
      );
    },
    [startDownload],
  );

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
            downloading={downloadingId === item.id}
            progressFraction={downloadingId === item.id ? progressFraction : 0}
            onDownload={() => handleDownload(item)}
            onDelete={() => handleDelete(item)}
            onSelect={() => handleSelect(item)}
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
