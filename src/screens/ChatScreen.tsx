import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RouteProp } from '@react-navigation/native';
import { useHeaderHeight } from '@react-navigation/elements';
import {
  appendMessage,
  createConversation,
  deleteMessagesAfter,
  generateUniqueTitle,
  getAllMessagesForPrompt,
  getConversation,
  getMessages,
  setConversationModel,
  updateMessageContent,
} from '../services/conversationStore';
import { listAllAvailableModels } from '../services/availableModels';
import { pickModelForNewConversation } from '../services/newConversation';
import {
  clearPendingPickedModel,
  peekPendingPickedModel,
} from '../services/pickedModel';
import { setBlankNewChat } from '../services/activeChatStore';
import { countTokens, loadModel, stopCompletion, streamCompletion, unloadModel } from '../services/llama';
import {
  countRemoteTokens,
  RemoteCompletionCancelledError,
  runRemoteCompletion,
  stopRemoteCompletion,
} from '../services/remoteInference';
import { buildPromptMessages } from '../services/chatContext';
import { getMaxResponseTokens, getSamplingParams, getSystemPrompt } from '../services/preferences';
import { ChatBubble, PruneDivider, TruncatedNotice } from '../components/ChatBubble';
import { MessageInput, type EditingMessage } from '../components/MessageInput';
import { useTheme } from '../theme/useTheme';
import type { ThemeColors } from '../theme/colors';
import type { ChatMessage, ChatRole, InstalledModel, RootStackParamList } from '../types';

type Navigation = NativeStackNavigationProp<RootStackParamList, 'Chat'>;
type ChatRoute = RouteProp<RootStackParamList, 'Chat'>;

const PAGE_SIZE = 30;

// Used for incognito messages, which never touch appendMessage (no DB row
// to generate a real id from) — distinct prefix from conversationStore's
// own id scheme purely so a stray log line is easy to recognize as local.
function makeLocalMessage(conversationId: string, role: ChatRole, content: string): ChatMessage {
  return {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    conversationId,
    role,
    content,
    createdAt: Date.now(),
  };
}

// chatContext.ts's buildPromptMessages takes a token counter as a
// parameter rather than importing llama.ts's countTokens directly, so it
// stays backend-agnostic — this is what picks the right one for whichever
// model is actually active. Remote counting (countRemoteTokens) is a
// best-effort approximation (see remoteInference.ts), not parity with the
// on-device tokenizer.
function getCountTokensFn(model: InstalledModel | null): (text: string) => Promise<number> {
  if (model?.tier === 'remote' && model.remoteUrl) {
    const remoteUrl = model.remoteUrl;
    return (text: string) => countRemoteTokens(remoteUrl, text);
  }
  return countTokens;
}

// Header "compose" button for an already-real conversation — a square
// outline left open at the top-right corner, with a pencil crossing
// diagonally through the gap. Matches the standard "new chat" glyph used
// by ChatGPT/Claude's own headers rather than a plain "+".
function ComposeButton({ colors, onPress }: { colors: ThemeColors; onPress: () => void }) {
  return (
    <TouchableOpacity style={composeStyles.button} onPress={onPress} hitSlop={8}>
      <View style={composeStyles.icon}>
        <View style={[composeStyles.edgeLeft, { backgroundColor: colors.ink }]} />
        <View style={[composeStyles.edgeBottom, { backgroundColor: colors.ink }]} />
        <View style={[composeStyles.edgeRight, { backgroundColor: colors.ink }]} />
        <View style={[composeStyles.edgeTop, { backgroundColor: colors.ink }]} />
        <View style={[composeStyles.pencil, { backgroundColor: colors.ink }]} />
      </View>
    </TouchableOpacity>
  );
}

const composeStyles = StyleSheet.create({
  button: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    width: 18,
    height: 18,
  },
  edgeLeft: {
    position: 'absolute',
    left: 0,
    top: 2,
    width: 1.6,
    height: 16,
    borderRadius: 1,
  },
  edgeBottom: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    width: 16,
    height: 1.6,
    borderRadius: 1,
  },
  edgeRight: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 1.6,
    height: 9,
    borderRadius: 1,
  },
  edgeTop: {
    position: 'absolute',
    left: 0,
    top: 2,
    width: 10,
    height: 1.6,
    borderRadius: 1,
  },
  pencil: {
    position: 'absolute',
    top: -1,
    right: -2,
    width: 3,
    height: 15,
    borderRadius: 1.5,
    transform: [{ rotate: '45deg' }],
  },
});

export function ChatScreen() {
  const navigation = useNavigation<Navigation>();
  const route = useRoute<ChatRoute>();
  // The route param this screen was actually opened with — read once and
  // never updated by this screen itself (see handleSend), so it can safely
  // stay the init effect's dependency without that effect re-firing when a
  // "New Chat" becomes a real conversation partway through this screen's
  // life. `conversationId` state below is the up-to-date working value
  // everywhere else once that happens.
  const routeConversationId = route.params.conversationId;
  // Read fresh on every render (not just in an effect) so the "Switching
  // to X" loading view (further down) can appear on the very first render
  // after returning from SwitchModelScreen — before the focus effect below
  // has even run, let alone finished the actual switch.
  const pendingPickedModel = peekPendingPickedModel();
  const headerHeight = useHeaderHeight();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [conversationId, setConversationId] = useState<string | null>(
    routeConversationId ?? null,
  );
  const [currentModel, setCurrentModel] = useState<InstalledModel | null>(null);
  const [contextSize, setContextSize] = useState(4096);
  const [modelReady, setModelReady] = useState(false);
  const [loadProgress, setLoadProgress] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Only ever changeable before the first message is sent (see the welcome
  // view's toggle below) — once a conversation exists, real or incognito,
  // this is locked in for its lifetime rather than something that could
  // retroactively change what's already been kept or discarded.
  const [isIncognito, setIsIncognito] = useState(false);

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
  // Same v1-simplification spirit — llama.cpp's own measured throughput for
  // the most recent reply, shown as a lightweight honesty signal rather
  // than an estimate. Cleared on the next send, same as lastTruncated.
  const [lastTokensPerSecond, setLastTokensPerSecond] = useState<number | null>(null);
  const [editingMessage, setEditingMessage] = useState<EditingMessage | null>(null);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);

  const listRef = useRef<FlatList>(null);
  // Whether auto-scroll should keep following new content. Starts true
  // (pinned); a manual scroll away from the bottom during generation
  // un-pins it (checked in scrollToBottomImmediate below), and scrolling
  // back down — by hand or via the floating button — re-pins it. A ref,
  // not state: read inside a scroll-event-driven callback that fires on
  // every frame of momentum scrolling, where a state update's extra
  // re-render would be wasted work.
  const isPinnedToBottomRef = useRef(true);

  // Tracks which model is actually loaded right now. Used as a fast-path
  // check by the picked-model focus effect below (skip reloading if the
  // "new" choice is already what's loaded) — a ref rather than currentModel
  // state so it's never stale inside an async closure regardless of
  // exactly when that closure runs.
  const loadedModelIdRef = useRef<string | null>(null);

  // Mirrors `messages` for incognito's in-memory prompt history. handleSend
  // and friends aren't re-created on every message (messages isn't in their
  // dependency arrays — deliberately, to avoid recreating them that often),
  // so reading `messages` directly inside those closures would see a stale
  // array; this ref is always current regardless.
  const messagesRef = useRef<ChatMessage[]>([]);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // Lets Sidebar's "New Chat" button pick the right transition (see
  // activeChatStore.ts) without relying on route params, which never get
  // updated once this screen's own conversationId goes from null to real.
  useEffect(() => {
    setBlankNewChat(conversationId === null);
  }, [conversationId]);

  // Recomputes the context-usage bar from a given message history — used
  // both for a real conversation (history fetched from the database) and
  // an incognito one (history taken straight from messagesRef, since
  // there's no database row to fetch from).
  const refreshUsage = useCallback(
    async (fullHistory: ChatMessage[]) => {
      const [systemPrompt, maxTokens] = await Promise.all([
        getSystemPrompt(),
        getMaxResponseTokens(),
      ]);
      const built = await buildPromptMessages(
        fullHistory,
        contextSize,
        systemPrompt,
        maxTokens,
        getCountTokensFn(currentModel),
      );
      setUsageFraction(built.usageFraction);
      setPrunedCount(built.prunedCount);
    },
    [contextSize, currentModel],
  );

  useEffect(() => {
    let cancelled = false;

    async function init() {
      if (routeConversationId) {
        const conv = await getConversation(routeConversationId);
        if (!conv || cancelled) {
          setLoadError('Conversation not found.');
          return;
        }
        navigation.setOptions({ title: conv.title });

        const installed = await listAllAvailableModels();
        const model = installed.find(m => m.id === conv.modelId);
        if (!model) {
          setLoadError('This conversation’s model is no longer available.');
          return;
        }
        setCurrentModel(model);
        setContextSize(model.contextSize);

        if (model.tier === 'remote') {
          // Nothing to load locally — but the on-device context from a
          // previous model (if any) is still resident in memory unless
          // explicitly released, which would be wasted RAM while the
          // active model is actually running on the Mac.
          await unloadModel();
        } else {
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
        }
        loadedModelIdRef.current = model.id;

        const initialMessages = await getMessages(routeConversationId, { limit: PAGE_SIZE });
        // Computed once up front so the context bar reflects an existing
        // conversation's real history the moment it opens, rather than
        // sitting at 0% (as if the conversation were empty) until the next
        // message is actually sent.
        const fullHistory = await getAllMessagesForPrompt(routeConversationId);
        const [systemPrompt, maxTokens] = await Promise.all([
          getSystemPrompt(),
          getMaxResponseTokens(),
        ]);
        const built = await buildPromptMessages(
          fullHistory,
          model.contextSize,
          systemPrompt,
          maxTokens,
          getCountTokensFn(model),
        );
        if (!cancelled) {
          setMessages(initialMessages);
          setHasMoreOlder(initialMessages.length === PAGE_SIZE);
          setUsageFraction(built.usageFraction);
          setPrunedCount(built.prunedCount);
          setModelReady(true);
        }
        return;
      }

      // No conversationId — the "New Chat" landing view. Nothing gets
      // written to the database here; a real conversation only comes into
      // existence once handleSend below actually creates one.
      const model = await pickModelForNewConversation();
      if (cancelled) {
        return;
      }
      if (!model) {
        navigation.replace('ModelManager');
        return;
      }
      setCurrentModel(model);
      setContextSize(model.contextSize);
      navigation.setOptions({ title: 'New Chat' });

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
      loadedModelIdRef.current = model.id;

      if (!cancelled) {
        setMessages([]);
        setHasMoreOlder(false);
        setUsageFraction(0);
        setPrunedCount(0);
        setModelReady(true);
      }
    }

    init();
    return () => {
      cancelled = true;
    };
  }, [routeConversationId, navigation]);

  // Handles a model choice made on SwitchModelScreen, whether this chat is
  // still the ephemeral "New Chat" landing view (nothing to persist yet —
  // just swap what's loaded in memory) or a real conversation (persist the
  // change too). Reads pickedModel.ts rather than a route param — see that
  // file for why — and fires on focus, since goBack() from SwitchModelScreen
  // returns here via a focus event, not a param change.
  useFocusEffect(
    useCallback(() => {
      const pending = peekPendingPickedModel();
      if (!pending) {
        return;
      }
      let cancelled = false;

      async function applyPickedModel() {
        if (!pending) {
          return;
        }
        try {
          if (pending.modelId === loadedModelIdRef.current) {
            return;
          }
          const installed = await listAllAvailableModels();
          const model = installed.find(m => m.id === pending.modelId);
          if (!model) {
            return;
          }

          setModelReady(false);
          setLoadProgress(0);
          if (model.tier === 'remote') {
            // Same reasoning as the init effect above — free whatever
            // on-device context might still be resident now that it's
            // not the active model anymore.
            await unloadModel();
          } else {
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
          }
          if (cancelled) {
            return;
          }

          loadedModelIdRef.current = model.id;
          setCurrentModel(model);
          setContextSize(model.contextSize);

          if (conversationId && !isIncognito) {
            await setConversationModel(conversationId, model.id);
            const fullHistory = await getAllMessagesForPrompt(conversationId);
            if (!cancelled) {
              await refreshUsage(fullHistory);
            }
          } else if (conversationId && isIncognito) {
            if (!cancelled) {
              await refreshUsage(messagesRef.current);
            }
          } else {
            setUsageFraction(0);
            setPrunedCount(0);
          }

          if (!cancelled) {
            setModelReady(true);
          }
        } finally {
          // Cleared here regardless of outcome (including "already loaded"
          // and "model not found") so a stale pick can never bleed into a
          // later focus of this same screen, or a different one.
          clearPendingPickedModel();
        }
      }

      applyPickedModel();
      return () => {
        cancelled = true;
      };
    }, [conversationId, isIncognito, refreshUsage]),
  );

  const handleOpenSwitchModel = useCallback(() => {
    if (!currentModel) {
      return;
    }
    navigation.navigate('SwitchModel', {
      conversationId: conversationId ?? undefined,
      currentModelId: currentModel.id,
    });
  }, [navigation, conversationId, currentModel]);

  // Same destination as the sidebar's "New chat" — a reset, not a push, so
  // this never stacks up a second blank chat behind the one it creates.
  // Only shown once a conversation is real (see the header effect below);
  // already being on the blank landing view has no use for this button.
  const handleComposeNewChat = useCallback(() => {
    navigation.reset({ index: 0, routes: [{ name: 'Chat', params: {} }] });
  }, [navigation]);

  useEffect(() => {
    navigation.setOptions({
      headerRight: conversationId
        ? () => <ComposeButton colors={colors} onPress={handleComposeNewChat} />
        : undefined,
    });
  }, [navigation, conversationId, colors, handleComposeNewChat]);

  useEffect(() => {
    if (modelReady) {
      requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: false }));
    }
  }, [modelReady]);

  // Fires after the list's actual layout catches up with new content (a
  // growing streamed bubble, a newly-sent message) — unlike calling
  // scrollToEnd() directly from the per-token callback, this doesn't race
  // ahead of the real measured height. Animated:false is deliberate: an
  // animated scroll takes ~250-350ms, and tokens can arrive faster than
  // that, so successive animated calls were interrupting each other and
  // never quite landing on the true bottom — an immediate jump on every
  // firing always lands exactly at the current absolute end instead.
  //
  // Gated on isPinnedToBottomRef: if the user scrolled up to read earlier
  // messages while a reply is still generating, this backs off instead of
  // fighting them back down to the bottom on every new token.
  const scrollToBottomImmediate = useCallback(() => {
    if (!isPinnedToBottomRef.current) {
      return;
    }
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: false }));
  }, []);

  const handleContentSizeChange = useCallback(() => {
    scrollToBottomImmediate();
  }, [scrollToBottomImmediate]);

  const loadOlder = useCallback(async () => {
    // hasMoreOlder is only ever true for a real, already-loaded conversation
    // (the ephemeral "New Chat" view sets it false), so conversationId is
    // guaranteed here — the check still narrows it for TypeScript.
    if (loadingOlder || !hasMoreOlder || messages.length === 0 || !conversationId) {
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
    async (
      historyForPrompt: ChatMessage[],
    ): Promise<{ content: string; truncated: boolean; tokensPerSecond: number }> => {
      const [systemPrompt, maxTokens, sampling] = await Promise.all([
        getSystemPrompt(),
        getMaxResponseTokens(),
        getSamplingParams(),
      ]);
      const built = await buildPromptMessages(
        historyForPrompt,
        contextSize,
        systemPrompt,
        maxTokens,
        getCountTokensFn(currentModel),
      );
      setUsageFraction(built.usageFraction);
      setPrunedCount(built.prunedCount);

      // Remote has no token-by-token callback — the streaming spike (see
      // the remote-inference plan) found RN's fetch can't deliver
      // incremental chunks on iOS, so this is a single await instead.
      // streamingText was already set to '' by the caller before this
      // runs, which the streaming bubble already renders as a "…"
      // placeholder (ChatBubble's ListFooterComponent fallback) — that's
      // the only "loading" indicator the remote path gets, since there's
      // nothing to stream into it.
      const outcome =
        currentModel?.tier === 'remote' && currentModel.remoteUrl
          ? await runRemoteCompletion(currentModel.remoteUrl, built.messages, sampling, maxTokens)
          : await streamCompletion(
              built.messages,
              partial => setStreamingText(partial),
              sampling,
              maxTokens,
            );
      return {
        content: outcome.content,
        truncated: outcome.truncated,
        tokensPerSecond: outcome.tokensPerSecond,
      };
    },
    [contextSize, currentModel],
  );

  const handleSend = useCallback(
    async (text: string) => {
      let activeConversationId = conversationId;

      if (!activeConversationId) {
        // First message of a "New Chat" — this is the moment it actually
        // becomes a real, saved conversation and appears in the sidebar
        // (or, if incognito was toggled on, a permanently unsaved one —
        // that choice is locked in right here).
        if (!currentModel) {
          return;
        }
        if (isIncognito) {
          activeConversationId = `incognito-${Date.now()}`;
          navigation.setOptions({ title: 'Incognito Chat' });
        } else {
          const rawTitle = text.length > 40 ? `${text.slice(0, 40)}…` : text;
          const title = await generateUniqueTitle(rawTitle);
          const newConversation = await createConversation(currentModel.id, title);
          activeConversationId = newConversation.id;
          navigation.setOptions({ title });
        }
        setConversationId(activeConversationId);
      }

      const userMessage = isIncognito
        ? makeLocalMessage(activeConversationId, 'user', text)
        : await appendMessage(activeConversationId, 'user', text);
      setMessages(prev => [...prev, userMessage]);

      // Sending always snaps back to the bottom regardless of where the
      // user had scrolled to before — same expectation as Claude/ChatGPT.
      isPinnedToBottomRef.current = true;
      setIsSending(true);
      setStreamingText('');
      setLastTruncated(false);
      setLastTokensPerSecond(null);
      try {
        const fullHistory = isIncognito
          ? [...messagesRef.current, userMessage]
          : await getAllMessagesForPrompt(activeConversationId);
        const { content, truncated, tokensPerSecond } = await runCompletion(fullHistory);

        const assistantMessage = isIncognito
          ? makeLocalMessage(activeConversationId, 'assistant', content)
          : await appendMessage(activeConversationId, 'assistant', content);
        setMessages(prev => [...prev, assistantMessage]);
        setLastTruncated(truncated);
        setLastTokensPerSecond(tokensPerSecond);
        await refreshUsage([...fullHistory, assistantMessage]);
      } catch (error) {
        // A deliberate Stop tap during a remote completion surfaces as
        // this error (see RemoteCompletionCancelledError) rather than a
        // resolved partial result the way on-device stopCompletion()
        // behaves — the user asked for this, so it shouldn't read as a
        // failure. Unlike on-device stop, there's no partial text to keep:
        // the remote path has no token-by-token access, only a single
        // all-at-once response, so stopping early means nothing.
        if (!(error instanceof RemoteCompletionCancelledError)) {
          setLoadError(error instanceof Error ? error.message : 'Failed to generate a reply.');
        }
      } finally {
        setStreamingText(null);
        setIsSending(false);
        // The finished message renders with its action-icon row, which the
        // streaming footer bubble never had — that's a further content-size
        // increase beyond the last streamed frame, so settle again once it's
        // actually on screen rather than trusting the in-flight scroll to
        // already cover it.
        scrollToBottomImmediate();
      }
    },
    [conversationId, currentModel, isIncognito, navigation, runCompletion, scrollToBottomImmediate, refreshUsage],
  );

  const handleStop = useCallback(() => {
    if (currentModel?.tier === 'remote') {
      stopRemoteCompletion();
      return;
    }
    stopCompletion();
  }, [currentModel]);

  // Distance-from-bottom threshold below which the floating scroll-to-bottom
  // button hides itself — small enough that it doesn't flicker in and out
  // from a couple pixels of momentum scroll.
  const SCROLL_TO_BOTTOM_THRESHOLD = 120;

  const handleScroll = useCallback(
    (event: { nativeEvent: { contentOffset: { y: number }; contentSize: { height: number }; layoutMeasurement: { height: number } } }) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      const distanceFromBottom =
        contentSize.height - contentOffset.y - layoutMeasurement.height;
      const atBottom = distanceFromBottom <= SCROLL_TO_BOTTOM_THRESHOLD;
      setShowScrollToBottom(!atBottom);
      // This fires for every scroll-position change regardless of cause
      // (a user drag, or our own programmatic scrollToEnd calls) — but
      // that's fine here: while pinned, our own calls keep the position at
      // the bottom, so this just keeps re-confirming pinned==true. The
      // only way distanceFromBottom actually grows is a real user drag
      // away from the bottom, which is exactly what should un-pin it.
      isPinnedToBottomRef.current = atBottom;
    },
    [],
  );

  const handleScrollToBottomPress = useCallback(() => {
    isPinnedToBottomRef.current = true;
    listRef.current?.scrollToEnd({ animated: true });
  }, []);

  const handleEditStart = useCallback((message: ChatMessage) => {
    setEditingMessage({ id: message.id, content: message.content });
  }, []);

  const handleCancelEdit = useCallback(() => {
    setEditingMessage(null);
  }, []);

  const handleSaveEdit = useCallback(
    async (messageId: string, newContent: string) => {
      // Editing only ever targets an already-persisted (or already-sent,
      // for incognito) message, which only exists once this conversation
      // is real — conversationId is guaranteed set by the time this can be
      // called.
      if (!conversationId) {
        return;
      }
      if (!isIncognito) {
        await updateMessageContent(messageId, newContent);
        await deleteMessagesAfter(conversationId, messageId);
      }
      setEditingMessage(null);

      let truncatedHistory: ChatMessage[] = [];
      setMessages(prev => {
        const idx = prev.findIndex(m => m.id === messageId);
        if (idx === -1) {
          return prev;
        }
        truncatedHistory = [...prev.slice(0, idx), { ...prev[idx], content: newContent }];
        return truncatedHistory;
      });

      isPinnedToBottomRef.current = true;
      setIsSending(true);
      setStreamingText('');
      setLastTruncated(false);
      setLastTokensPerSecond(null);
      try {
        const fullHistory = isIncognito
          ? truncatedHistory
          : await getAllMessagesForPrompt(conversationId);
        const { content, truncated, tokensPerSecond } = await runCompletion(fullHistory);
        const assistantMessage = isIncognito
          ? makeLocalMessage(conversationId, 'assistant', content)
          : await appendMessage(conversationId, 'assistant', content);
        setMessages(prev => [...prev, assistantMessage]);
        setLastTruncated(truncated);
        setLastTokensPerSecond(tokensPerSecond);
        await refreshUsage([...fullHistory, assistantMessage]);
      } catch (error) {
        // A deliberate Stop tap during a remote completion surfaces as
        // this error (see RemoteCompletionCancelledError) rather than a
        // resolved partial result the way on-device stopCompletion()
        // behaves — the user asked for this, so it shouldn't read as a
        // failure. Unlike on-device stop, there's no partial text to keep:
        // the remote path has no token-by-token access, only a single
        // all-at-once response, so stopping early means nothing.
        if (!(error instanceof RemoteCompletionCancelledError)) {
          setLoadError(error instanceof Error ? error.message : 'Failed to generate a reply.');
        }
      } finally {
        setStreamingText(null);
        setIsSending(false);
        scrollToBottomImmediate();
      }
    },
    [conversationId, isIncognito, runCompletion, scrollToBottomImmediate, refreshUsage],
  );

  const handleRegenerate = useCallback(async () => {
    // Same reasoning as handleSaveEdit above — regenerating only ever
    // targets an already-persisted (or already-sent) assistant reply.
    if (isSending || messages.length === 0 || !conversationId) {
      return;
    }
    const last = messages[messages.length - 1];
    if (last.role !== 'assistant') {
      return;
    }

    setMessages(prev => prev.slice(0, -1));
    isPinnedToBottomRef.current = true;
    setIsSending(true);
    setStreamingText('');
    setLastTruncated(false);
    setLastTokensPerSecond(null);
    try {
      const fullHistory = isIncognito
        ? messagesRef.current.slice(0, -1)
        : await getAllMessagesForPrompt(conversationId);
      // Regenerating means asking again without the old answer in the
      // prompt — drop it, not just off-screen but out of what the model
      // sees, or it would just be echoed back.
      const historyWithoutLastReply = isIncognito ? fullHistory : fullHistory.slice(0, -1);
      const { content, truncated, tokensPerSecond } = await runCompletion(historyWithoutLastReply);

      if (!isIncognito) {
        await updateMessageContent(last.id, content);
      }
      const updatedLast = { ...last, content };
      setMessages(prev => [...prev, updatedLast]);
      setLastTruncated(truncated);
      setLastTokensPerSecond(tokensPerSecond);
      await refreshUsage([...historyWithoutLastReply, updatedLast]);
    } catch (error) {
      if (!(error instanceof RemoteCompletionCancelledError)) {
        setLoadError(error instanceof Error ? error.message : 'Failed to generate a reply.');
      }
    } finally {
      setStreamingText(null);
      setIsSending(false);
      scrollToBottomImmediate();
    }
  }, [conversationId, isIncognito, isSending, messages, runCompletion, scrollToBottomImmediate, refreshUsage]);

  if (loadError) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>{loadError}</Text>
      </View>
    );
  }

  // pendingPickedModel is checked directly here (not just !modelReady) so
  // this loading view appears on the very first render after navigating
  // back from SwitchModelScreen — before the focus effect above has even
  // run, let alone reached its own setModelReady(false). Waiting for the
  // effect meant one frame of the previous model's chat was visible again
  // first.
  if (!modelReady || pendingPickedModel) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={styles.loadingText}>
          {pendingPickedModel
            ? `Switching to ${pendingPickedModel.modelName}… ${Math.round(loadProgress * 100)}%`
            : `Loading model… ${Math.round(loadProgress * 100)}%`}
        </Text>
      </View>
    );
  }

  const usagePercent = Math.round(usageFraction * 100);
  const usageColor =
    usagePercent >= 90 ? colors.danger : usagePercent >= 70 ? colors.warning : colors.textMuted;

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={headerHeight}
    >
      <View style={styles.usageBar}>
        <View style={styles.usageRow}>
          <View style={styles.usageLeftGroup}>
            <Text style={[styles.usageText, { color: usageColor }]}>
              Context: {usagePercent}%
            </Text>
            {isIncognito ? (
              <View style={styles.incognitoBadge}>
                <Text style={styles.incognitoBadgeText}>Incognito</Text>
              </View>
            ) : null}
          </View>
          <TouchableOpacity style={styles.modelPill} onPress={handleOpenSwitchModel}>
            <Text style={styles.modelPillText} numberOfLines={1}>
              {currentModel?.name ?? ''}
            </Text>
            <Text style={styles.modelPillChevron}>⌄</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.usageTrack}>
          <View
            style={[
              styles.usageFill,
              { width: `${usagePercent}%`, backgroundColor: usageColor },
            ]}
          />
        </View>
        {prunedCount > 0 ? (
          <Text style={styles.usagePrunedText}>Some earlier messages left out of memory</Text>
        ) : null}
      </View>

      <View style={styles.listWrapper}>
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
              onEdit={
                item.role === 'user' && !isSending ? () => handleEditStart(item) : undefined
              }
            />
          )}
          onContentSizeChange={handleContentSizeChange}
          onScroll={handleScroll}
          scrollEventThrottle={100}
          keyboardDismissMode="interactive"
          ListHeaderComponent={
            <>
              {loadingOlder ? (
                <ActivityIndicator style={styles.loadOlderSpinner} color={colors.textMuted} />
              ) : hasMoreOlder ? (
                <TouchableOpacity onPress={loadOlder} style={styles.loadOlderButton}>
                  <Text style={styles.loadOlderText}>Load earlier messages</Text>
                </TouchableOpacity>
              ) : null}
              {prunedCount > 0 ? <PruneDivider /> : null}
            </>
          }
          ListEmptyComponent={
            <View style={styles.welcome}>
              <Text style={styles.welcomeHeading}>What would you like to talk about?</Text>
              {currentModel ? (
                <Text style={styles.welcomeModel}>Using {currentModel.name}</Text>
              ) : null}
              <Text style={styles.welcomePrivacy}>
                {currentModel?.tier === 'remote'
                  ? 'Running on your Mac over your local network — never leaves a device you own, no account, no cloud.'
                  : 'Runs entirely on this device — nothing you type ever leaves it.'}
              </Text>
              <View style={styles.incognitoToggleRow}>
                <View style={styles.incognitoToggleTextColumn}>
                  <Text style={styles.incognitoToggleLabel}>Incognito</Text>
                  <Text style={styles.incognitoToggleDescription}>
                    Don't save this chat — it disappears when you leave.
                  </Text>
                </View>
                <Switch value={isIncognito} onValueChange={setIsIncognito} />
              </View>
            </View>
          }
          ListFooterComponent={
            streamingText !== null ? (
              <ChatBubble
                message={{
                  id: 'streaming',
                  // A synthetic display-only object (like the 'streaming'
                  // id above) — by the time this actually renders,
                  // conversationId state is set (handleSend sets it before
                  // streaming starts), but the fallback keeps this typed
                  // as a real ChatMessage without a non-null assertion.
                  conversationId: conversationId ?? '',
                  role: 'assistant',
                  content: streamingText || '…',
                  createdAt: Date.now(),
                }}
                isStreaming
              />
            ) : lastTruncated || lastTokensPerSecond !== null ? (
              <View style={styles.footerNotices}>
                {lastTruncated ? <TruncatedNotice /> : null}
                {lastTokensPerSecond !== null ? (
                  <Text style={styles.generationInfoText}>
                    {lastTokensPerSecond.toFixed(1)} tok/s
                  </Text>
                ) : null}
              </View>
            ) : undefined
          }
          contentContainerStyle={[styles.listContent, messages.length === 0 && styles.listContentEmpty]}
        />
        {showScrollToBottom ? (
          <TouchableOpacity style={styles.scrollToBottomButton} onPress={handleScrollToBottomPress}>
            <View style={styles.scrollToBottomArrow} />
          </TouchableOpacity>
        ) : null}
      </View>

      <MessageInput
        onSend={handleSend}
        onStop={handleStop}
        isGenerating={isSending}
        editingMessage={editingMessage}
        onSaveEdit={handleSaveEdit}
        onCancelEdit={handleCancelEdit}
      />
    </KeyboardAvoidingView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    flex: {
      flex: 1,
      backgroundColor: colors.background,
    },
    centered: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
      backgroundColor: colors.background,
    },
    loadingText: {
      marginTop: 12,
      color: colors.textMuted,
      fontSize: 14,
    },
    errorText: {
      color: colors.danger,
      fontSize: 15,
      textAlign: 'center',
    },
    usageBar: {
      paddingVertical: 6,
      paddingHorizontal: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    usageText: {
      fontSize: 12,
    },
    usageRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 4,
    },
    usageLeftGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 1,
    },
    incognitoBadge: {
      marginLeft: 8,
      paddingVertical: 2,
      paddingHorizontal: 6,
      borderRadius: 8,
      backgroundColor: colors.accent,
    },
    incognitoBadgeText: {
      fontSize: 10,
      fontWeight: '700',
      color: colors.accentText,
    },
    modelPill: {
      flexDirection: 'row',
      alignItems: 'center',
      maxWidth: '45%',
      paddingVertical: 2,
      paddingHorizontal: 8,
      borderRadius: 12,
      backgroundColor: colors.surfaceMuted,
    },
    modelPillText: {
      fontSize: 11,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    modelPillChevron: {
      fontSize: 10,
      color: colors.textMuted,
      marginLeft: 3,
    },
    usageTrack: {
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.surfaceMuted,
      overflow: 'hidden',
    },
    usageFill: {
      height: '100%',
    },
    usagePrunedText: {
      marginTop: 4,
      fontSize: 11,
      color: colors.textMuted,
    },
    listWrapper: {
      flex: 1,
    },
    scrollToBottomButton: {
      position: 'absolute',
      right: 16,
      bottom: 12,
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.borderMuted,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.15,
      shadowRadius: 3,
      elevation: 2,
    },
    scrollToBottomArrow: {
      width: 8,
      height: 8,
      borderRightWidth: 1.6,
      borderBottomWidth: 1.6,
      borderColor: colors.textSecondary,
      transform: [{ rotate: '45deg' }, { translateY: -2 }],
    },
    listContent: {
      paddingTop: 10,
      paddingBottom: 28,
    },
    listContentEmpty: {
      flexGrow: 1,
    },
    welcome: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 32,
    },
    welcomeHeading: {
      fontSize: 20,
      fontWeight: '700',
      color: colors.inkStrong,
      textAlign: 'center',
      marginBottom: 8,
    },
    welcomeModel: {
      fontSize: 14,
      color: colors.textMuted,
      marginBottom: 20,
    },
    welcomePrivacy: {
      fontSize: 13,
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 19,
    },
    incognitoToggleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 24,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderRadius: 12,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    incognitoToggleTextColumn: {
      flex: 1,
      marginRight: 12,
    },
    incognitoToggleLabel: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.ink,
    },
    incognitoToggleDescription: {
      fontSize: 12,
      color: colors.textMuted,
      marginTop: 2,
    },
    footerNotices: {
      alignItems: 'center',
    },
    generationInfoText: {
      marginTop: 2,
      marginBottom: 8,
      fontSize: 11,
      color: colors.textMuted,
    },
    loadOlderSpinner: {
      marginVertical: 10,
    },
    loadOlderButton: {
      alignItems: 'center',
      paddingVertical: 10,
    },
    loadOlderText: {
      color: colors.ink,
      fontSize: 13,
      fontWeight: '600',
    },
  });
