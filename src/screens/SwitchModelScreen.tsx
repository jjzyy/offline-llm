import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, SafeAreaView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import { listInstalledModels } from '../services/modelStore';
import { setPendingPickedModel } from '../services/pickedModel';
import type { InstalledModel, RootStackParamList } from '../types';

type Navigation = NativeStackNavigationProp<RootStackParamList, 'SwitchModel'>;
type SwitchModelRoute = RouteProp<RootStackParamList, 'SwitchModel'>;

// A pure picker — it never touches the database itself. It hands the choice
// back to Chat via pickedModel.ts and a plain goBack(), and Chat decides
// what that means: persist it against a real conversation, or just hold it
// in memory for a not-yet-sent "New Chat". Used both from the "New Chat"
// landing view (no conversation yet) and mid-chat (an existing one) — the
// two cases only differ in whether `conversationId` is set, which this
// screen doesn't need to care about.
export function SwitchModelScreen() {
  const navigation = useNavigation<Navigation>();
  const route = useRoute<SwitchModelRoute>();
  const { currentModelId } = route.params;
  const [installed, setInstalled] = useState<InstalledModel[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listInstalledModels().then(models => {
      setInstalled(models);
      setLoading(false);
    });
  }, []);

  const handlePick = useCallback(
    (model: InstalledModel) => {
      if (model.id !== currentModelId) {
        setPendingPickedModel(model.id, model.name);
      }
      navigation.goBack();
    },
    [currentModelId, navigation],
  );

  if (loading) {
    return <SafeAreaView style={styles.container} />;
  }

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.heading}>Choose a model</Text>
      <FlatList
        data={installed}
        keyExtractor={item => item.id}
        renderItem={({ item }) => {
          const isCurrent = item.id === currentModelId;
          return (
            <TouchableOpacity style={styles.card} onPress={() => handlePick(item)}>
              <View style={styles.cardTextColumn}>
                <Text style={styles.cardName}>{item.name}</Text>
                {isCurrent ? <Text style={styles.cardCurrent}>Current model</Text> : null}
              </View>
              {!isCurrent ? <Text style={styles.chevron}>›</Text> : null}
            </TouchableOpacity>
          );
        }}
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
  heading: {
    fontSize: 13,
    color: '#6B7280',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
  },
  listContent: {
    paddingVertical: 8,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginHorizontal: 12,
    marginVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E5E7EB',
  },
  cardTextColumn: {
    flex: 1,
  },
  cardName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#111827',
  },
  cardCurrent: {
    fontSize: 12,
    color: '#2F6FED',
    fontWeight: '600',
    marginTop: 2,
  },
  chevron: {
    fontSize: 18,
    color: '#C4C9D1',
  },
});
