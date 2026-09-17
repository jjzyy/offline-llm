import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, SafeAreaView, StyleSheet, Text, TextInput } from 'react-native';
import { deleteConversation, listConversations, renameConversation } from '../services/conversationStore';
import { navigationRef } from '../navigation/navigationRef';
import { ConversationListItem } from '../components/ConversationListItem';
import { useTheme } from '../theme/useTheme';
import type { ThemeColors } from '../theme/colors';
import type { Conversation } from '../types';

// The full browsing view the sidebar's collapsed list hands off to once
// there are more conversations than comfortably fit in the drawer (see
// VISIBLE_CONVERSATION_LIMIT in Sidebar.tsx). Same interactions as the
// sidebar's own list (select/rename/delete) — deliberately duplicated
// rather than shared, since this is a plain full screen with its own
// header (search always visible, no icon-toggle) rather than a drawer
// squeezed for space.
export function AllChatsScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const refresh = useCallback(() => {
    listConversations().then(setConversations);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const filtered = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return conversations;
    }
    return conversations.filter(c => c.title.toLowerCase().includes(query));
  }, [conversations, searchQuery]);

  const handleSelect = useCallback((conversation: Conversation) => {
    navigationRef.current?.reset({
      index: 0,
      routes: [{ name: 'Chat', params: { conversationId: conversation.id } }],
    });
  }, []);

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

  const handleRename = useCallback(
    (conversation: Conversation) => {
      Alert.prompt(
        'Rename conversation',
        undefined,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Save',
            onPress: async title => {
              const trimmed = title?.trim();
              if (trimmed) {
                await renameConversation(conversation.id, trimmed);
                refresh();
              }
            },
          },
        ],
        'plain-text',
        conversation.title,
      );
    },
    [refresh],
  );

  const handleLongPress = useCallback(
    (conversation: Conversation) => {
      Alert.alert(conversation.title, undefined, [
        { text: 'Rename', onPress: () => handleRename(conversation) },
        { text: 'Delete', style: 'destructive', onPress: () => handleDelete(conversation) },
        { text: 'Cancel', style: 'cancel' },
      ]);
    },
    [handleDelete, handleRename],
  );

  return (
    <SafeAreaView style={styles.container}>
      <TextInput
        style={styles.searchInput}
        value={searchQuery}
        onChangeText={setSearchQuery}
        placeholder="Search conversations"
        placeholderTextColor={colors.placeholder}
        autoCorrect={false}
        clearButtonMode="while-editing"
      />
      <FlatList
        data={filtered}
        keyExtractor={item => item.id}
        renderItem={({ item }) => (
          <ConversationListItem
            conversation={item}
            onPress={() => handleSelect(item)}
            onLongPress={() => handleLongPress(item)}
          />
        )}
        ListEmptyComponent={
          <Text style={styles.emptyText}>
            {searchQuery ? 'No matching conversations.' : 'No conversations yet.'}
          </Text>
        }
        keyboardShouldPersistTaps="handled"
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
    searchInput: {
      marginHorizontal: 16,
      marginTop: 12,
      marginBottom: 8,
      paddingVertical: 9,
      paddingHorizontal: 12,
      borderRadius: 10,
      backgroundColor: colors.surfaceMuted,
      fontSize: 15,
      color: colors.ink,
    },
    emptyText: {
      paddingHorizontal: 16,
      paddingVertical: 12,
      fontSize: 13,
      color: colors.textMuted,
    },
  });
