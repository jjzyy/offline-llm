import React, { useCallback, useState } from 'react';
import {
  Alert,
  FlatList,
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { deleteConversation, listConversations } from '../services/conversationStore';
import { ConversationListItem } from '../components/ConversationListItem';
import type { Conversation, RootStackParamList } from '../types';

type Navigation = NativeStackNavigationProp<RootStackParamList, 'ConversationList'>;

export function ConversationListScreen() {
  const navigation = useNavigation<Navigation>();
  const [conversations, setConversations] = useState<Conversation[]>([]);

  const refresh = useCallback(() => {
    listConversations().then(setConversations);
  }, []);

  useFocusEffect(refresh);

  const handleDelete = useCallback(
    (conversation: Conversation) => {
      Alert.alert('Delete conversation', `Delete "${conversation.title}"?`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            await deleteConversation(conversation.id);
            refresh();
          },
        },
      ]);
    },
    [refresh],
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Conversations</Text>
        <TouchableOpacity
          style={styles.newButton}
          onPress={() => navigation.navigate('ModelManager', { selectFor: 'newConversation' })}
        >
          <Text style={styles.newButtonText}>+ New</Text>
        </TouchableOpacity>
      </View>

      {conversations.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>
            No conversations yet. Start one with "+ New" above — everything runs
            fully on this device, no connection required.
          </Text>
        </View>
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={item => item.id}
          renderItem={({ item }) => (
            <ConversationListItem
              conversation={item}
              onPress={() => navigation.navigate('Chat', { conversationId: item.id })}
              onDelete={() => handleDelete(item)}
            />
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E7EB',
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#111827',
  },
  newButton: {
    backgroundColor: '#2F6FED',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  newButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
  },
  emptyText: {
    textAlign: 'center',
    color: '#6B7280',
    fontSize: 15,
    lineHeight: 22,
  },
});
