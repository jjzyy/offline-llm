import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  Alert,
  Animated,
  Dimensions,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { deleteConversation, listConversations, renameConversation } from '../services/conversationStore';
import { closeSidebar, getSnapshot, subscribe } from '../services/sidebarStore';
import {
  getSnapshot as getQueueSnapshot,
  subscribe as subscribeQueue,
} from '../services/downloadQueue';
import { navigationRef } from '../navigation/navigationRef';
import { ConversationListItem } from './ConversationListItem';
import type { Conversation } from '../types';

const SCREEN_WIDTH = Dimensions.get('window').width;
const PANEL_WIDTH = Math.min(320, SCREEN_WIDTH * 0.84);

export function Sidebar() {
  const { open } = useSyncExternalStore(subscribe, getSnapshot);
  const queue = useSyncExternalStore(subscribeQueue, getQueueSnapshot);
  const insets = useSafeAreaInsets();
  const translateX = useRef(new Animated.Value(-PANEL_WIDTH)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  // Clears whenever the sidebar closes, so reopening it never surfaces a
  // stale filter from a previous session of browsing.
  useEffect(() => {
    if (!open) {
      setSearchQuery('');
    }
  }, [open]);

  const filteredConversations = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return conversations;
    }
    return conversations.filter(c => c.title.toLowerCase().includes(query));
  }, [conversations, searchQuery]);

  useEffect(() => {
    Animated.timing(translateX, {
      toValue: open ? 0 : -PANEL_WIDTH,
      duration: 220,
      useNativeDriver: true,
    }).start();
    Animated.timing(backdropOpacity, {
      toValue: open ? 1 : 0,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [open, translateX, backdropOpacity]);

  const refreshConversations = useCallback(() => {
    listConversations().then(setConversations);
  }, []);

  useEffect(() => {
    if (open) {
      refreshConversations();
    }
  }, [open, refreshConversations]);

  const resetToChat = useCallback((conversationId: string) => {
    closeSidebar();
    navigationRef.current?.reset({
      index: 0,
      routes: [{ name: 'Chat', params: { conversationId } }],
    });
  }, []);

  const handleSelectConversation = useCallback(
    (conversation: Conversation) => {
      resetToChat(conversation.id);
    },
    [resetToChat],
  );

  // No conversation gets created here — Chat's own "New Chat" landing state
  // (no conversationId) handles picking the default model and doesn't touch
  // the database at all until an actual message is sent. If a non-default
  // model is wanted, that's a switch from within that same landing view,
  // not a separate picker step.
  const handleNewChat = useCallback(() => {
    const currentRoute = navigationRef.current?.getCurrentRoute();
    const alreadyOnNewChat =
      currentRoute?.name === 'Chat' &&
      !(currentRoute.params as { conversationId?: string } | undefined)?.conversationId;

    closeSidebar();
    // Already there — don't reset. A reset would tear down and rebuild the
    // screen from scratch, discarding any in-memory state (most
    // noticeably: a model switched away from the default) and forcing a
    // pointless reload of the very model that's already loaded.
    if (alreadyOnNewChat) {
      return;
    }
    navigationRef.current?.reset({ index: 0, routes: [{ name: 'Chat', params: {} }] });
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
            refreshConversations();
          },
        },
      ]);
    },
    [refreshConversations],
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
                refreshConversations();
              }
            },
          },
        ],
        'plain-text',
        conversation.title,
      );
    },
    [refreshConversations],
  );

  const handleLongPressConversation = useCallback(
    (conversation: Conversation) => {
      Alert.alert(conversation.title, undefined, [
        { text: 'Rename', onPress: () => handleRename(conversation) },
        { text: 'Delete', style: 'destructive', onPress: () => handleDelete(conversation) },
        { text: 'Cancel', style: 'cancel' },
      ]);
    },
    [handleDelete, handleRename],
  );

  // Settings now presents as a modal sheet on top of whatever's currently
  // showing (see RootNavigator) rather than replacing it — a plain
  // navigate, not a reset, so the chat underneath is preserved exactly as
  // it was and reappears once the sheet is dismissed. Model Manager and
  // About live inside that sheet now (pushed from Settings itself), not as
  // their own sidebar entries — the sidebar's job is switching between
  // chats; anything else is "a separate area," reached through Settings.
  // Deliberately doesn't close the sidebar first — Settings presents as a
  // native modal sheet that layers above everything in the app, sidebar
  // included, so it just overlays on top. Dismissing the sheet reveals the
  // sidebar still open right where it was.
  const handleOpenSettings = useCallback(() => {
    navigationRef.current?.navigate('Settings');
  }, []);

  return (
    <>
      <Animated.View
        pointerEvents={open ? 'auto' : 'none'}
        style={[styles.backdrop, { opacity: backdropOpacity }]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={closeSidebar} />
      </Animated.View>

      <Animated.View
        pointerEvents={open ? 'auto' : 'none'}
        style={[
          styles.panel,
          { width: PANEL_WIDTH, paddingTop: insets.top, transform: [{ translateX }] },
        ]}
      >
        <TouchableOpacity style={styles.newChatButton} onPress={handleNewChat}>
          <View style={styles.newChatIcon} />
          <Text style={styles.newChatText}>New Chat</Text>
        </TouchableOpacity>

        {queue.activeId ? (
          <View style={styles.downloadBanner}>
            <Text style={styles.downloadBannerText} numberOfLines={1}>
              Downloading {queue.activeName}… {Math.round(queue.activeProgress * 100)}%
            </Text>
          </View>
        ) : null}

        <Text style={styles.sectionLabel}>Conversations</Text>
        {conversations.length > 0 ? (
          <TextInput
            style={styles.searchInput}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search conversations"
            placeholderTextColor="#9CA3AF"
            autoCorrect={false}
            clearButtonMode="while-editing"
          />
        ) : null}
        <FlatList
          data={filteredConversations}
          keyExtractor={item => item.id}
          renderItem={({ item }) => (
            <ConversationListItem
              conversation={item}
              onPress={() => handleSelectConversation(item)}
              onLongPress={() => handleLongPressConversation(item)}
            />
          )}
          ListEmptyComponent={
            <Text style={styles.emptyText}>
              {searchQuery ? 'No matching conversations.' : 'No conversations yet.'}
            </Text>
          }
          style={styles.conversationList}
          keyboardShouldPersistTaps="handled"
        />

        <View style={[styles.bottomOptions, { paddingBottom: Math.max(8, insets.bottom) }]}>
          <SidebarRow label="Settings" onPress={handleOpenSettings} />
        </View>
      </Animated.View>
    </>
  );
}

function SidebarRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <TouchableOpacity style={styles.optionRow} onPress={onPress}>
      <Text style={styles.optionRowText}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.4)',
    zIndex: 10,
  },
  panel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#FFFFFF',
    zIndex: 11,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: '#E5E7EB',
  },
  newChatButton: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 12,
    marginTop: 8,
    marginBottom: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#2F6FED',
  },
  newChatIcon: {
    width: 14,
    height: 14,
    marginRight: 8,
    borderRadius: 3,
    borderWidth: 1.6,
    borderColor: '#FFFFFF',
  },
  newChatText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 15,
  },
  downloadBanner: {
    marginHorizontal: 16,
    marginBottom: 8,
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#EFF6FF',
  },
  downloadBannerText: {
    fontSize: 12,
    color: '#2F6FED',
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    color: '#9CA3AF',
    marginHorizontal: 16,
    marginBottom: 4,
    marginTop: 4,
  },
  searchInput: {
    marginHorizontal: 16,
    marginBottom: 8,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 9,
    backgroundColor: '#F3F4F6',
    fontSize: 14,
    color: '#111827',
  },
  conversationList: {
    flex: 1,
  },
  emptyText: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 13,
    color: '#9CA3AF',
  },
  bottomOptions: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5E7EB',
    paddingTop: 6,
  },
  optionRow: {
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  optionRowText: {
    fontSize: 15,
    color: '#111827',
  },
});
