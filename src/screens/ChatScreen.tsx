import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import { useHeaderHeight } from '@react-navigation/elements';
import {
  appendMessage,
  getAllMessagesForPrompt,
  getConversation,
  getMessages,
  renameConversation,
  updateMessageContent,
} from '../services/conversationStore';
import { listInstalledModels } from '../services/modelStore';
import { loadModel, stopCompletion, streamCompletion } from '../services/llama';
import { buildPromptMessages } from '../services/chatContext';
import { ChatBubble, PruneDivider, TruncatedNotice } from '../components/ChatBubble';
import { MessageInput } from '../components/MessageInput';
import type { ChatMessage, Conversation, RootStackParamList } from '../types';

type Navigation = NativeStackNavigationProp<RootStackParamList, 'Chat'>;
type ChatRoute = RouteProp<RootStackParamList, 'Chat'>;

const PAGE_SIZE = 30;
const DEFAULT_TITLE = 'New Conversation';

export function ChatScreen() {
  const navigation = useNavigation<Navigation>();
  const route = useRoute<ChatRoute>();
  const { conversationId } = route.params;
  const headerHeight = useHeaderHeight();

  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [contextSize, setContextSize] = useState(4096);
  const [modelReady, setModelReady] = useState(false);
  const [loadProgress, setLoadProgress] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const [streamingText, setStreamingText] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [usageFraction, setUsageFraction] = useState(0);
  // v1 simplification: the divider marks that pruning has happened for this
  // conversation, shown above the oldest currently-loaded page. It doesn't
  // pinpoint the exact message boundary across pagination pages — a fine
  // approximation given typical conversations fit in the first page or two.
  const [prunedCount, setPrunedCount] = useState(0);
  // v1 simplification, same spirit as prunedCount above: transient
  // screen-only state, not persisted per-message — clears the moment you
  // send the next message rather than staying attached to that bubble
  // forever.
  const [lastTruncated, setLastTruncated] = useState(false);

  const listRef = useRef<FlatList>(null);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      const conv = await getConversation(conversationId);
      if (!conv || cancelled) {
        setLoadError('Conversation not found.');
        return;
      }
      setConversation(conv);
      navigation.setOptions({ title: conv.title });

      const installed = await listInstalledModels();
      const model = installed.find(m => m.id === conv.modelId);
      if (!model) {
        setLoadError('This conversation’s model is no longer installed.');
        return;
      }
      setContextSize(model.contextSize);

      try {
        await loadModel(model.filePath, model.contextSize, fraction => {
          if (!cancelled) {
            setLoadProgress(fraction);
          }
        });
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : 'Failed to load model.');
        }
        return;
      }

      const initialMessages = await getMessages(conversationId, { limit: PAGE_SIZE });
      if (!cancelled) {
        setMessages(initialMessages);
        setHasMoreOlder(initialMessages.length === PAGE_SIZE);
        setModelReady(true);
      }
    }

    init();
    return () => {
      cancelled = true;
    };
  }, [conversationId, navigation]);

  useEffect(() => {
    if (modelReady) {
      requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: false }));
    }
  }, [modelReady]);

  // Fires after the list's actual layout catches up with new content (a
  // growing streamed bubble, a newly-sent message) — unlike calling
  // scrollToEnd() directly from the per-token callback, this doesn't race
  // ahead of the real measured height, which was why the last line used to
  // render flush against the bottom edge with no breathing room, looking
  // half cut-off while text was still arriving.
  const handleContentSizeChange = useCallback(() => {
    listRef.current?.scrollToEnd({ animated: true });
  }, []);

  const loadOlder = useCallback(async () => {
    if (loadingOlder || !hasMoreOlder || messages.length === 0) {
      return;
    }
    setLoadingOlder(true);
    const older = await getMessages(conversationId, {
      limit: PAGE_SIZE,
      beforeId: messages[0].id,
    });
    setMessages(prev => [...older, ...prev]);
    setHasMoreOlder(older.length === PAGE_SIZE);
    setLoadingOlder(false);
  }, [conversationId, hasMoreOlder, loadingOlder, messages]);

  const runCompletion = useCallback(
    async (historyForPrompt: ChatMessage[]): Promise<{ content: string; truncated: boolean }> => {
      const built = await buildPromptMessages(historyForPrompt, contextSize);
      setUsageFraction(built.usageFraction);
      setPrunedCount(built.prunedCount);
      const outcome = await streamCompletion(built.messages, partial => setStreamingText(partial));
      return { content: outcome.content, truncated: outcome.truncated };
    },
    [contextSize],
  );

  const handleSend = useCallback(
    async (text: string) => {
      const userMessage = await appendMessage(conversationId, 'user', text);
      setMessages(prev => [...prev, userMessage]);

      if (conversation && conversation.title === DEFAULT_TITLE) {
        const title = text.length > 40 ? `${text.slice(0, 40)}…` : text;
        await renameConversation(conversationId, title);
        setConversation(prev => (prev ? { ...prev, title } : prev));
        navigation.setOptions({ title });
      }

      setIsSending(true);
      setStreamingText('');
      setLastTruncated(false);
      try {
        const fullHistory = await getAllMessagesForPrompt(conversationId);
        const { content, truncated } = await runCompletion(fullHistory);

        const assistantMessage = await appendMessage(conversationId, 'assistant', content);
        setMessages(prev => [...prev, assistantMessage]);
        setLastTruncated(truncated);
      } catch (error) {
        setLoadError(error instanceof Error ? error.message : 'Failed to generate a reply.');
      } finally {
        setStreamingText(null);
        setIsSending(false);
      }
    },
    [conversation, conversationId, navigation, runCompletion],
  );

  const handleStop = useCallback(() => {
    stopCompletion();
  }, []);

  const handleRegenerate = useCallback(async () => {
    if (isSending || messages.length === 0) {
      return;
    }
    const last = messages[messages.length - 1];
    if (last.role !== 'assistant') {
      return;
    }

    setMessages(prev => prev.slice(0, -1));
    setIsSending(true);
    setStreamingText('');
    setLastTruncated(false);
    try {
      const fullHistory = await getAllMessagesForPrompt(conversationId);
      // Regenerating means asking again without the old answer in the
      // prompt — drop it, not just off-screen but out of what the model
      // sees, or it would just be echoed back.
      const historyWithoutLastReply = fullHistory.slice(0, -1);
      const { content, truncated } = await runCompletion(historyWithoutLastReply);

      await updateMessageContent(last.id, content);
      setMessages(prev => [...prev, { ...last, content }]);
      setLastTruncated(truncated);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Failed to generate a reply.');
    } finally {
      setStreamingText(null);
      setIsSending(false);
    }
  }, [conversationId, isSending, messages, runCompletion]);

  if (loadError) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>{loadError}</Text>
      </View>
    );
  }

  if (!modelReady) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#2F6FED" />
        <Text style={styles.loadingText}>
          Loading model… {Math.round(loadProgress * 100)}%
        </Text>
      </View>
    );
  }

  const usagePercent = Math.round(usageFraction * 100);
  const usageColor = usagePercent >= 90 ? '#EF4444' : usagePercent >= 70 ? '#F59E0B' : '#6B7280';

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={headerHeight}
    >
      <View style={styles.usageBar}>
        <Text style={[styles.usageText, { color: usageColor }]}>
          Context: {usagePercent}%
          {prunedCount > 0 ? ' · some earlier messages left out of memory' : ''}
        </Text>
      </View>

      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={item => item.id}
        renderItem={({ item, index }) => (
          <ChatBubble
            message={item}
            isLastAssistantMessage={
              !isSending && index === messages.length - 1 && item.role === 'assistant'
            }
            onRegenerate={handleRegenerate}
          />
        )}
        onContentSizeChange={handleContentSizeChange}
        ListHeaderComponent={
          <>
            {loadingOlder ? (
              <ActivityIndicator style={styles.loadOlderSpinner} color="#9CA3AF" />
            ) : hasMoreOlder ? (
              <TouchableOpacity onPress={loadOlder} style={styles.loadOlderButton}>
                <Text style={styles.loadOlderText}>Load earlier messages</Text>
              </TouchableOpacity>
            ) : null}
            {prunedCount > 0 ? <PruneDivider /> : null}
          </>
        }
        ListFooterComponent={
          streamingText !== null ? (
            <ChatBubble
              message={{
                id: 'streaming',
                conversationId,
                role: 'assistant',
                content: streamingText || '…',
                createdAt: Date.now(),
              }}
            />
          ) : lastTruncated ? (
            <TruncatedNotice />
          ) : undefined
        }
        contentContainerStyle={styles.listContent}
      />

      <MessageInput onSend={handleSend} onStop={handleStop} isGenerating={isSending} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#FFFFFF',
  },
  loadingText: {
    marginTop: 12,
    color: '#6B7280',
    fontSize: 14,
  },
  errorText: {
    color: '#EF4444',
    fontSize: 15,
    textAlign: 'center',
  },
  usageBar: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E7EB',
  },
  usageText: {
    fontSize: 12,
  },
  listContent: {
    paddingTop: 10,
    paddingBottom: 28,
  },
  loadOlderSpinner: {
    marginVertical: 10,
  },
  loadOlderButton: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  loadOlderText: {
    color: '#2F6FED',
    fontSize: 13,
    fontWeight: '600',
  },
});
