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
import Svg, { Circle, G, Rect } from 'react-native-svg';
import { deleteConversation, listConversations, renameConversation } from '../services/conversationStore';
import { closeSidebar, getSnapshot, subscribe } from '../services/sidebarStore';
import {
  getSnapshot as getQueueSnapshot,
  subscribe as subscribeQueue,
} from '../services/downloadQueue';
import {
  getSnapshot as getThemePreferenceSnapshot,
  setThemePreference,
  subscribe as subscribeThemePreference,
} from '../services/themePreferenceStore';
import {
  getSnapshot as getActiveChatSnapshot,
  subscribe as subscribeActiveChat,
} from '../services/activeChatStore';
import { navigationRef } from '../navigation/navigationRef';
import { ConversationListItem } from './ConversationListItem';
import { useTheme } from '../theme/useTheme';
import type { ThemeColors } from '../theme/colors';
import type { ThemePreference } from '../services/preferences';
import type { Conversation } from '../types';

const SCREEN_WIDTH = Dimensions.get('window').width;
const PANEL_WIDTH = Math.min(320, SCREEN_WIDTH * 0.84);
// Above this, the drawer collapses to the most recent conversations plus
// an "All chats" row rather than growing the list indefinitely — browsing
// the complete history is what AllChatsScreen is for. Only applies to the
// unfiltered view; an active search always shows every match.
const VISIBLE_CONVERSATION_LIMIT = 8;

const APPEARANCE_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'Auto' },
];

export function Sidebar() {
  const { open } = useSyncExternalStore(subscribe, getSnapshot);
  const queue = useSyncExternalStore(subscribeQueue, getQueueSnapshot);
  const themePreference = useSyncExternalStore(subscribeThemePreference, getThemePreferenceSnapshot);
  const { isBlankNewChat } = useSyncExternalStore(subscribeActiveChat, getActiveChatSnapshot);
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const translateX = useRef(new Animated.Value(-PANEL_WIDTH)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [searchActive, setSearchActive] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  // Clears whenever the sidebar closes, so reopening it never surfaces a
  // stale filter (or an open search field) from a previous session of
  // browsing.
  useEffect(() => {
    if (!open) {
      setSearchActive(false);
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

  const isCollapsed = !searchQuery.trim() && filteredConversations.length > VISIBLE_CONVERSATION_LIMIT;
  const visibleConversations = isCollapsed
    ? filteredConversations.slice(0, VISIBLE_CONVERSATION_LIMIT)
    : filteredConversations;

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

  const handleToggleSearch = useCallback(() => {
    setSearchActive(prev => {
      const next = !prev;
      if (!next) {
        setSearchQuery('');
      }
      return next;
    });
  }, []);

  // Fires once the search field has actually mounted (searchActive just
  // flipped true) rather than racing its own state update.
  useEffect(() => {
    if (searchActive) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [searchActive]);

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
  //
  // isBlankNewChat comes from activeChatStore, which ChatScreen keeps live
  // as its own conversationId changes — not from route params. An earlier
  // version read `getCurrentRoute().params.conversationId` for this same
  // check, which goes stale the moment a "New Chat" becomes a real
  // conversation (ChatScreen never writes that back into route params —
  // see its routeConversationId comment), so it kept reading "still blank"
  // long after that stopped being true and silently skipped navigating.
  // This reads live state instead, so it's safe to skip the reset again:
  // already being on the blank landing view means there's nowhere to
  // navigate to, so this just closes the sidebar and lets that read as
  // "sliding back" rather than playing a full reset transition over a
  // screen that isn't actually changing.
  const handleNewChat = useCallback(() => {
    closeSidebar();
    if (isBlankNewChat) {
      return;
    }
    navigationRef.current?.reset({ index: 0, routes: [{ name: 'Chat', params: {} }] });
  }, [isBlankNewChat]);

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
  // it was and reappears once the sheet is dismissed. Deliberately doesn't
  // close the sidebar first — Settings presents as a native modal sheet
  // that layers above everything in the app, sidebar included, so it just
  // overlays on top. Dismissing the sheet reveals the sidebar still open
  // right where it was. Model Manager gets the identical treatment below —
  // it's back to being its own sidebar entry (not a row buried inside
  // Settings), but it's still "a separate area" the same way Settings is,
  // not chat-switching, so it keeps the same pageSheet + overlay-on-top
  // pattern rather than becoming a plain push.
  const handleOpenSettings = useCallback(() => {
    navigationRef.current?.navigate('Settings');
  }, []);

  const handleOpenModelManager = useCallback(() => {
    navigationRef.current?.navigate('ModelManager');
  }, []);

  // A plain push (not a modal sheet like Settings) — browsing the full
  // conversation history is an extension of the sidebar's own job
  // (switching between chats), not a separate area the way Settings is.
  const handleOpenAllChats = useCallback(() => {
    closeSidebar();
    navigationRef.current?.navigate('AllChats');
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
        <View style={styles.headerRow}>
          <Text style={styles.sectionLabel}>Conversations</Text>
          <TouchableOpacity style={styles.searchToggle} onPress={handleToggleSearch} hitSlop={8}>
            {searchActive ? (
              <CloseIcon colors={colors} />
            ) : (
              <SearchIcon colors={colors} />
            )}
          </TouchableOpacity>
        </View>
        {searchActive ? (
          <TextInput
            ref={searchInputRef}
            style={styles.searchInput}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search conversations"
            placeholderTextColor={colors.placeholder}
            autoCorrect={false}
            clearButtonMode="while-editing"
          />
        ) : null}

        {queue.activeId ? (
          <View style={styles.downloadBanner}>
            <Text style={styles.downloadBannerText} numberOfLines={1}>
              Downloading {queue.activeName}… {Math.round(queue.activeProgress * 100)}%
            </Text>
          </View>
        ) : null}

        <View style={styles.listArea}>
          <FlatList
            data={visibleConversations}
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
          {/* A sibling of the FlatList, not a ListFooterComponent — inside
              the list's own scroll content this sat right after the last
              visible item with a gap of blank space below it whenever the
              8 items didn't fill the panel's height. As a plain flex-column
              sibling here, the FlatList's own flex: 1 absorbs exactly the
              remaining space, which pins this row to the bottom of the
              list area regardless of how many conversations are shown. */}
          {isCollapsed ? (
            <TouchableOpacity style={styles.allChatsRow} onPress={handleOpenAllChats}>
              <Text style={styles.allChatsRowText}>All chats</Text>
              <Text style={styles.chevron}>›</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={[styles.bottomOptions, { paddingBottom: Math.max(8, insets.bottom) }]}>
          <TouchableOpacity style={styles.optionRow} onPress={handleOpenModelManager}>
            <View style={styles.optionIconBadge}>
              <ModelsIcon colors={colors} />
            </View>
            <Text style={styles.optionRowText}>Model Manager</Text>
          </TouchableOpacity>
          <View style={styles.appearanceRow}>
            <Text style={styles.appearanceLabel}>Appearance</Text>
            <View style={styles.appearanceSegments}>
              {APPEARANCE_OPTIONS.map(option => {
                const selected = option.value === themePreference;
                return (
                  <TouchableOpacity
                    key={option.value}
                    style={[styles.appearanceSegment, selected && styles.appearanceSegmentSelected]}
                    onPress={() => setThemePreference(option.value)}
                  >
                    <Text
                      style={[
                        styles.appearanceSegmentText,
                        selected && styles.appearanceSegmentTextSelected,
                      ]}
                    >
                      {option.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
          <View style={styles.settingsRowWrapper}>
            <TouchableOpacity style={styles.optionRow} onPress={handleOpenSettings}>
              <View style={styles.optionIconBadge}>
                <GearIcon colors={colors} />
              </View>
              <Text style={styles.optionRowText}>Settings</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.newChatFab} onPress={handleNewChat}>
              <PlusIcon colors={colors} />
              <Text style={styles.newChatFabText}>New chat</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Animated.View>
    </>
  );
}

function SearchIcon({ colors }: { colors: ThemeColors }) {
  return (
    <View style={iconStyles.searchIcon}>
      <View style={[iconStyles.searchGlass, { borderColor: colors.textSecondary }]} />
      <View style={[iconStyles.searchHandle, { backgroundColor: colors.textSecondary }]} />
    </View>
  );
}

function CloseIcon({ colors }: { colors: ThemeColors }) {
  return (
    <View style={iconStyles.closeIcon}>
      <View
        style={[
          iconStyles.closeLine,
          { backgroundColor: colors.textSecondary, transform: [{ rotate: '45deg' }] },
        ]}
      />
      <View
        style={[
          iconStyles.closeLine,
          { backgroundColor: colors.textSecondary, transform: [{ rotate: '-45deg' }] },
        ]}
      />
    </View>
  );
}

function PlusIcon({ colors }: { colors: ThemeColors }) {
  return (
    <View style={iconStyles.plusIcon}>
      <View style={[iconStyles.plusBar, iconStyles.plusBarHorizontal, { backgroundColor: colors.accentText }]} />
      <View style={[iconStyles.plusBar, iconStyles.plusBarVertical, { backgroundColor: colors.accentText }]} />
    </View>
  );
}

// Three hand-built View attempts (4-tooth, 8-tooth ring+teeth, 8-tooth
// solid-disc) all read as approximations at best — plain Views can't do a
// clean rounded rect at an arbitrary rotation the way a real vector can.
// This is a real SVG gear instead: 4 identical teeth rects, each centered
// on the icon's own center and rotated 0/45/90/135deg (one rect = two
// opposite teeth, so 4 rects = 8 teeth, guaranteeing perfect radial
// symmetry), under a solid disc with a small punched hole — genuinely
// transparent this time (no background-color-matching hack needed), since
// SVG supports real compositing.
function GearIcon({ colors }: { colors: ThemeColors }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 16 16">
      <G x={8} y={8}>
        <Rect x={-1.2} y={-6.3} width={2.4} height={12.6} rx={0.7} fill={colors.ink} />
        <Rect x={-1.2} y={-6.3} width={2.4} height={12.6} rx={0.7} fill={colors.ink} rotation={45} />
        <Rect x={-1.2} y={-6.3} width={2.4} height={12.6} rx={0.7} fill={colors.ink} rotation={90} />
        <Rect x={-1.2} y={-6.3} width={2.4} height={12.6} rx={0.7} fill={colors.ink} rotation={135} />
        <Circle r={4.45} fill={colors.ink} />
        <Circle r={1.95} fill={colors.surfaceMuted} />
      </G>
    </Svg>
  );
}

// A simple package/box outline — deliberately not an action glyph like a
// download arrow. Tapping this just opens Model Manager; it doesn't start
// downloading anything, so the icon shouldn't imply that it does. Reads
// as "here's where your models live," not "tap to fetch something now."
function ModelsIcon({ colors }: { colors: ThemeColors }) {
  return (
    <View style={iconStyles.modelsIcon}>
      <View style={[iconStyles.modelsBoxTab, { backgroundColor: colors.ink }]} />
      <View style={[iconStyles.modelsBox, { borderColor: colors.ink }]} />
      <View style={[iconStyles.modelsBoxSeam, { backgroundColor: colors.ink }]} />
    </View>
  );
}

const iconStyles = StyleSheet.create({
  searchIcon: {
    width: 18,
    height: 18,
  },
  searchGlass: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 1.6,
  },
  // Starts right at the glass's outer edge (not deep inside it — that
  // read as the handle poking through the ring rather than meeting it)
  // and runs out to the icon box's bottom-right corner.
  searchHandle: {
    position: 'absolute',
    left: 7.1,
    top: 11.7,
    width: 11,
    height: 1.8,
    borderRadius: 1,
    transform: [{ rotate: '45deg' }],
  },
  closeIcon: {
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeLine: {
    position: 'absolute',
    width: 14,
    height: 1.6,
    borderRadius: 1,
  },
  plusIcon: {
    width: 14,
    height: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusBar: {
    position: 'absolute',
    borderRadius: 1,
  },
  plusBarHorizontal: {
    width: 14,
    height: 1.8,
  },
  plusBarVertical: {
    width: 1.8,
    height: 14,
  },
  modelsIcon: {
    width: 16,
    height: 16,
  },
  modelsBox: {
    position: 'absolute',
    left: 3,
    top: 4.5,
    width: 10,
    height: 9,
    borderRadius: 2,
    borderWidth: 1.6,
  },
  modelsBoxSeam: {
    position: 'absolute',
    left: 3,
    top: 7.5,
    width: 10,
    height: 1.3,
  },
  modelsBoxTab: {
    position: 'absolute',
    left: 6.3,
    top: 2.6,
    width: 3.4,
    height: 1.6,
    borderRadius: 1,
  },
});

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    backdrop: {
      ...StyleSheet.absoluteFill,
      backgroundColor: colors.overlay,
      zIndex: 10,
    },
    panel: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      backgroundColor: colors.background,
      zIndex: 11,
      borderRightWidth: StyleSheet.hairlineWidth,
      borderRightColor: colors.border,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginHorizontal: 16,
      marginTop: 10,
      marginBottom: 4,
    },
    searchToggle: {
      padding: 4,
    },
    downloadBanner: {
      marginHorizontal: 16,
      marginBottom: 8,
      padding: 8,
      borderRadius: 8,
      backgroundColor: colors.surfaceMuted,
    },
    downloadBannerText: {
      fontSize: 12,
      color: colors.textSecondary,
    },
    sectionLabel: {
      fontSize: 11,
      fontWeight: '700',
      letterSpacing: 0.5,
      color: colors.textMuted,
    },
    searchInput: {
      marginHorizontal: 16,
      marginBottom: 8,
      paddingVertical: 7,
      paddingHorizontal: 12,
      borderRadius: 9,
      backgroundColor: colors.surfaceMuted,
      fontSize: 14,
      color: colors.ink,
    },
    listArea: {
      flex: 1,
      position: 'relative',
    },
    conversationList: {
      flex: 1,
    },
    emptyText: {
      paddingHorizontal: 16,
      paddingVertical: 12,
      fontSize: 13,
      color: colors.textMuted,
    },
    bottomOptions: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      paddingTop: 10,
    },
    appearanceRow: {
      paddingHorizontal: 16,
      paddingBottom: 10,
    },
    appearanceLabel: {
      fontSize: 12,
      color: colors.textMuted,
      marginBottom: 6,
    },
    appearanceSegments: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceMuted,
      borderRadius: 9,
      padding: 2,
    },
    appearanceSegment: {
      flex: 1,
      paddingVertical: 6,
      borderRadius: 7,
      alignItems: 'center',
    },
    appearanceSegmentSelected: {
      backgroundColor: colors.accent,
    },
    appearanceSegmentText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    appearanceSegmentTextSelected: {
      color: colors.accentText,
    },
    optionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 10,
      paddingHorizontal: 16,
    },
    optionIconBadge: {
      width: 28,
      height: 28,
      borderRadius: 8,
      backgroundColor: colors.surfaceMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    optionRowText: {
      fontSize: 15,
      color: colors.ink,
    },
    allChatsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 12,
      paddingHorizontal: 16,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    allChatsRowText: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    chevron: {
      fontSize: 18,
      color: colors.textMuted,
    },
    // Relatively positioned so newChatFab (absolute) can anchor to THIS
    // row's own height, guaranteeing it's vertically centered on Settings
    // specifically regardless of exact paddings, rather than eyeballing an
    // offset against the whole footer block.
    settingsRowWrapper: {
      position: 'relative',
    },
    newChatFab: {
      position: 'absolute',
      right: 14,
      top: '50%',
      marginTop: -21,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 12,
      paddingHorizontal: 18,
      borderRadius: 24,
      backgroundColor: colors.accent,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.2,
      shadowRadius: 6,
      elevation: 4,
    },
    newChatFabText: {
      color: colors.accentText,
      fontWeight: '600',
      fontSize: 15,
    },
  });
