import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/useTheme';
import { useSpeechToText } from '../services/speechToText';
import { formatAttachmentForPrompt, pickAttachmentFile, type AttachedFile } from '../services/fileAttachment';
import type { ThemeColors } from '../theme/colors';

export type EditingMessage = { id: string; content: string };

export function MessageInput({
  onSend,
  onStop,
  isGenerating,
  editingMessage,
  onSaveEdit,
  onCancelEdit,
}: {
  onSend: (text: string) => void;
  onStop: () => void;
  isGenerating: boolean;
  editingMessage?: EditingMessage | null;
  onSaveEdit?: (id: string, text: string) => void;
  onCancelEdit?: () => void;
}) {
  const [text, setText] = useState('');
  const [attachedFile, setAttachedFile] = useState<AttachedFile | null>(null);
  const [isAttaching, setIsAttaching] = useState(false);
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { status: dictationStatus, errorMessage: dictationError, startListening, stopListening } =
    useSpeechToText();
  const isListening = dictationStatus === 'listening';

  // Populate the input with the message being edited each time a new one
  // starts (keyed off its id, not content, so re-editing the same message
  // after typing doesn't stomp on what's already there).
  useEffect(() => {
    if (editingMessage) {
      setText(editingMessage.content);
    }
  }, [editingMessage]);

  useEffect(() => {
    if (dictationError) {
      Alert.alert('Dictation unavailable', dictationError);
    }
  }, [dictationError]);

  const handleSend = () => {
    const trimmed = text.trim();
    if (!trimmed || isGenerating) {
      return;
    }
    // Stop-and-discard, not stop-and-flush: the field already holds
    // whatever text is being sent, so a trailing final transcript arriving
    // after send (stopListening's own flushed result) would just overwrite
    // it with something the user never saw or approved.
    if (isListening) {
      stopListening();
    }
    // Attachment content is invisible in the field itself (only the chip
    // shows it) but gets folded into the actual message content sent to
    // the model, ahead of what was typed — same message, no separate
    // role/row, so it rides along with normal token counting and pruning.
    const outgoing = attachedFile ? formatAttachmentForPrompt(attachedFile) + trimmed : trimmed;
    if (editingMessage) {
      onSaveEdit?.(editingMessage.id, outgoing);
    } else {
      onSend(outgoing);
    }
    setText('');
    setAttachedFile(null);
  };

  const handleCancelEdit = () => {
    setText('');
    setAttachedFile(null);
    onCancelEdit?.();
  };

  // Replaces the field's content on every partial result rather than
  // appending — matches how iOS's own keyboard dictation button behaves,
  // which is the model people already have for this.
  const handleToggleDictation = useCallback(() => {
    if (isListening) {
      stopListening();
      return;
    }
    startListening((transcript: string) => setText(transcript));
  }, [isListening, startListening, stopListening]);

  const handleAttach = useCallback(async () => {
    // A plain text file reads instantly, but a scanned PDF can take a
    // few real seconds to run through on-device OCR — worth a visible
    // loading state rather than a button that looks unresponsive.
    setIsAttaching(true);
    try {
      const file = await pickAttachmentFile();
      if (file) {
        setAttachedFile(file);
      }
    } catch (error) {
      Alert.alert(
        'Could not attach file',
        error instanceof Error ? error.message : 'Failed to read the selected file.',
      );
    } finally {
      setIsAttaching(false);
    }
  }, []);

  const handleRemoveAttachment = useCallback(() => {
    setAttachedFile(null);
  }, []);

  return (
    <View style={{ paddingBottom: Math.max(8, insets.bottom) }}>
      {editingMessage ? (
        <View style={styles.editBanner}>
          <Text style={styles.editBannerText}>Editing message</Text>
          <TouchableOpacity onPress={handleCancelEdit}>
            <Text style={styles.editBannerCancel}>Cancel</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {attachedFile ? (
        <View style={styles.attachmentChip}>
          <View style={styles.attachmentChipIcon}>
            <AttachIcon colors={colors} />
          </View>
          <Text style={styles.attachmentChipText} numberOfLines={1}>
            {attachedFile.name}
            {attachedFile.truncated ? ' (truncated)' : ''}
          </Text>
          <TouchableOpacity onPress={handleRemoveAttachment} hitSlop={8}>
            <Text style={styles.attachmentChipRemove}>✕</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      <View style={styles.container}>
        {isGenerating ? null : (
          <TouchableOpacity
            style={styles.attachButton}
            onPress={handleAttach}
            disabled={isAttaching}
          >
            {isAttaching ? (
              <ActivityIndicator size="small" color={colors.textSecondary} />
            ) : (
              <AttachIcon colors={colors} />
            )}
          </TouchableOpacity>
        )}
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder={isListening ? 'Listening…' : 'Message'}
          placeholderTextColor={colors.placeholder}
          multiline
          // Typing while a reply streams in is fine — handleSend already
          // no-ops on isGenerating, and Send is replaced by Stop during
          // generation, so there's no way to submit early. Only the
          // ability to send was ever meant to be blocked, not typing.
          //
          // scrollEnabled: false is a known workaround for a UITextView
          // quirk where a multiline input capped by maxHeight shows a
          // persistent (not just flash) scroll indicator even with barely
          // any content. Trade-off: once typed text actually exceeds
          // maxHeight, it'll clip instead of being scrollable within the
          // box — the full text is still there (nothing is lost), just
          // not all visible while typing further. Worth it for a chat
          // input where messages rarely run that long.
          scrollEnabled={false}
        />
        {isGenerating ? null : (
          <TouchableOpacity
            style={[styles.micButton, isListening && styles.micButtonActive]}
            onPress={handleToggleDictation}
          >
            {isListening ? (
              <View style={styles.micStopSquare} />
            ) : (
              <MicIcon colors={colors} />
            )}
          </TouchableOpacity>
        )}
        {isGenerating ? (
          <TouchableOpacity style={styles.stopButton} onPress={onStop}>
            <View style={styles.stopSquare} />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.sendButton, !text.trim() && styles.sendButtonDisabled]}
            onPress={handleSend}
            disabled={!text.trim()}
          >
            <Text style={styles.sendText}>{editingMessage ? 'Save' : 'Send'}</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

function MicIcon({ colors }: { colors: ThemeColors }) {
  return (
    <View style={micIconStyles.icon}>
      <View style={[micIconStyles.capsule, { backgroundColor: colors.textSecondary }]} />
      <View style={[micIconStyles.arc, { borderColor: colors.textSecondary }]} />
      <View style={[micIconStyles.stem, { backgroundColor: colors.textSecondary }]} />
      <View style={[micIconStyles.base, { backgroundColor: colors.textSecondary }]} />
    </View>
  );
}

// A circled "+" — the same convention iMessage uses for its own attach
// button, and much clearer at this size than an approximated paperclip
// built out of plain rectangles.
function AttachIcon({ colors }: { colors: ThemeColors }) {
  return (
    <View style={attachIconStyles.icon}>
      <View style={[attachIconStyles.ring, { borderColor: colors.textSecondary }]} />
      <View style={[attachIconStyles.bar, attachIconStyles.barHorizontal, { backgroundColor: colors.textSecondary }]} />
      <View style={[attachIconStyles.bar, attachIconStyles.barVertical, { backgroundColor: colors.textSecondary }]} />
    </View>
  );
}

const micIconStyles = StyleSheet.create({
  icon: {
    width: 18,
    height: 18,
  },
  capsule: {
    position: 'absolute',
    top: 0,
    left: 6,
    width: 6,
    height: 9,
    borderRadius: 3,
  },
  arc: {
    position: 'absolute',
    top: 6,
    left: 4,
    width: 10,
    height: 6,
    borderBottomLeftRadius: 5,
    borderBottomRightRadius: 5,
    borderLeftWidth: 1.6,
    borderRightWidth: 1.6,
    borderBottomWidth: 1.6,
  },
  stem: {
    position: 'absolute',
    top: 12,
    left: 8.2,
    width: 1.6,
    height: 4,
  },
  base: {
    position: 'absolute',
    top: 16,
    left: 5,
    width: 8,
    height: 1.6,
    borderRadius: 1,
  },
});

const attachIconStyles = StyleSheet.create({
  icon: {
    width: 18,
    height: 18,
  },
  ring: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.6,
  },
  bar: {
    position: 'absolute',
    borderRadius: 1,
  },
  barHorizontal: {
    width: 9,
    height: 1.6,
    top: 8.2,
    left: 4.5,
  },
  barVertical: {
    width: 1.6,
    height: 9,
    top: 4.5,
    left: 8.2,
  },
});

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    editBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 12,
      paddingVertical: 6,
      backgroundColor: colors.surfaceMuted,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    editBannerText: {
      fontSize: 12,
      color: colors.ink,
      fontWeight: '600',
    },
    editBannerCancel: {
      fontSize: 12,
      color: colors.textMuted,
    },
    attachmentChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginHorizontal: 12,
      marginTop: 8,
      paddingVertical: 7,
      paddingHorizontal: 10,
      borderRadius: 10,
      backgroundColor: colors.surfaceMuted,
      borderWidth: 1,
      borderColor: colors.borderMuted,
    },
    attachmentChipIcon: {
      flexShrink: 0,
    },
    attachmentChipText: {
      flex: 1,
      fontSize: 13,
      color: colors.ink,
    },
    attachmentChipRemove: {
      fontSize: 13,
      color: colors.textMuted,
      paddingHorizontal: 2,
    },
    container: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      padding: 8,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      backgroundColor: colors.background,
    },
    input: {
      flex: 1,
      maxHeight: 120,
      borderRadius: 18,
      backgroundColor: colors.surfaceMuted,
      borderWidth: 1,
      borderColor: colors.borderMuted,
      paddingHorizontal: 14,
      paddingVertical: 10,
      fontSize: 16,
      color: colors.ink,
    },
    attachButton: {
      marginRight: 8,
      width: 40,
      height: 40,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors.borderMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    micButton: {
      marginLeft: 8,
      width: 40,
      height: 40,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors.borderMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    micButtonActive: {
      borderColor: colors.danger,
      backgroundColor: colors.dangerMuted,
    },
    micStopSquare: {
      width: 12,
      height: 12,
      borderRadius: 2,
      backgroundColor: colors.danger,
    },
    sendButton: {
      marginLeft: 8,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 18,
      backgroundColor: colors.accent,
    },
    sendButtonDisabled: {
      opacity: 0.4,
    },
    sendText: {
      color: colors.accentText,
      fontWeight: '600',
    },
    stopButton: {
      marginLeft: 8,
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: colors.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stopSquare: {
      width: 12,
      height: 12,
      borderRadius: 2,
      backgroundColor: colors.accentText,
    },
  });
