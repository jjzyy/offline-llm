import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import Markdown from 'react-native-markdown-display';
import type { ChatMessage } from '../types';
import { useTheme } from '../theme/useTheme';
import type { ThemeColors } from '../theme/colors';

export function ChatBubble({
  message,
  isLastAssistantMessage,
  isStreaming,
  onRegenerate,
  onEdit,
}: {
  message: ChatMessage;
  isLastAssistantMessage?: boolean;
  isStreaming?: boolean;
  onRegenerate?: () => void;
  onEdit?: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const markdownStyles = useMemo(() => createMarkdownStyles(colors), [colors]);
  const isUser = message.role === 'user';

  // Structural pattern matched to ChatGPT/Claude rather than a generic
  // messaging app: only the user's side gets a filled bubble. Assistant
  // replies render as plain text with a small avatar mark instead — no
  // card, no fill — which is what actually reads as "AI transcript" rather
  // than "SMS thread".
  return (
    <View style={[styles.row, isUser ? styles.rowUser : styles.rowAssistant]}>
      {isUser ? (
        <View style={styles.columnUser}>
          <View style={styles.bubbleUser}>
            <Text style={styles.textUser}>{message.content}</Text>
          </View>
          {isStreaming ? null : (
            <View style={[styles.actionRow, styles.actionRowUser]}>
              <TouchableOpacity
                style={styles.actionButton}
                onPress={() => Clipboard.setString(message.content)}
              >
                <CopyIcon colors={colors} />
              </TouchableOpacity>
              {onEdit ? (
                <TouchableOpacity style={styles.actionButton} onPress={onEdit}>
                  <EditIcon colors={colors} />
                </TouchableOpacity>
              ) : null}
            </View>
          )}
        </View>
      ) : (
        <View style={styles.columnAssistant}>
          {isStreaming ? (
            // Markdown re-parses its whole input from scratch on every
            // render — fine once, but re-running that on every single
            // streamed token (against a string that's growing the entire
            // time) starved the JS thread badly enough to visibly stall
            // auto-scroll. Plain text while actively streaming, then a
            // single markdown parse once the message is finalized.
            <Text style={styles.textAssistant}>{message.content}</Text>
          ) : (
            <Markdown style={markdownStyles}>{message.content}</Markdown>
          )}
          {isStreaming ? null : (
            <View style={[styles.actionRow, styles.actionRowAssistant]}>
              <TouchableOpacity
                style={styles.actionButton}
                onPress={() => Clipboard.setString(message.content)}
              >
                <CopyIcon colors={colors} />
              </TouchableOpacity>
              {isLastAssistantMessage && onRegenerate ? (
                <TouchableOpacity style={styles.actionButton} onPress={onRegenerate}>
                  <RegenerateIcon colors={colors} />
                </TouchableOpacity>
              ) : null}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

function CopyIcon({ colors }: { colors: ThemeColors }) {
  return (
    <View style={iconStyles.icon}>
      <View style={[iconStyles.copyIconBack, { borderColor: colors.textMuted }]} />
      <View
        style={[
          iconStyles.copyIconFront,
          { borderColor: colors.textMuted, backgroundColor: colors.background },
        ]}
      />
    </View>
  );
}

function EditIcon({ colors }: { colors: ThemeColors }) {
  return (
    <View style={iconStyles.icon}>
      <View style={iconStyles.pencilContainer}>
        <View style={[iconStyles.pencilShaft, { backgroundColor: colors.textMuted }]} />
        <View style={[iconStyles.pencilTip, { borderTopColor: colors.textMuted }]} />
      </View>
    </View>
  );
}

function RegenerateIcon({ colors }: { colors: ThemeColors }) {
  return (
    <View style={iconStyles.icon}>
      <View style={[iconStyles.regenerateIconRing, { borderColor: colors.textMuted }]} />
    </View>
  );
}

// Divider shown when the live prompt prunes older turns (decision D12) —
// makes the memory boundary visible instead of a silent, confusing gap.
export function PruneDivider() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.dividerRow}>
      <Text style={styles.dividerText}>— earlier messages removed to make room —</Text>
    </View>
  );
}

// Same principle applied to output-length truncation: a reply that hit the
// n_predict cap mid-sentence should say so, not just stop looking finished.
export function TruncatedNotice() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.dividerRow}>
      <Text style={styles.dividerText}>— response cut short, ask it to continue —</Text>
    </View>
  );
}

const iconStyles = StyleSheet.create({
  icon: {
    width: 15,
    height: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyIconBack: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 2,
    borderWidth: 1.4,
    top: 0,
    left: 4,
  },
  copyIconFront: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 2,
    borderWidth: 1.4,
    bottom: 0,
    left: 0,
  },
  pencilContainer: {
    alignItems: 'center',
    transform: [{ rotate: '-45deg' }],
  },
  pencilShaft: {
    width: 3,
    height: 9,
    borderRadius: 1,
  },
  pencilTip: {
    width: 0,
    height: 0,
    borderLeftWidth: 1.5,
    borderRightWidth: 1.5,
    borderTopWidth: 3,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  regenerateIconRing: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1.6,
    borderStyle: 'dashed',
  },
});

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    row: {
      marginVertical: 9,
      marginHorizontal: 12,
      flexDirection: 'row',
    },
    rowUser: {
      justifyContent: 'flex-end',
    },
    rowAssistant: {
      justifyContent: 'flex-start',
    },
    columnUser: {
      alignItems: 'flex-end',
      maxWidth: '80%',
    },
    columnAssistant: {
      // flex: 1 (not just maxWidth) matters here: maxWidth alone only caps
      // a width, it doesn't GIVE this column a definite one, which a plain
      // Text/Markdown child needs to wrap correctly against.
      flex: 1,
      maxWidth: '92%',
    },
    bubbleUser: {
      backgroundColor: colors.surfaceMuted,
      borderRadius: 16,
      borderBottomRightRadius: 4,
      paddingVertical: 8,
      paddingHorizontal: 12,
    },
    textUser: {
      color: colors.ink,
      fontSize: 16,
    },
    textAssistant: {
      color: colors.ink,
      fontSize: 16,
      lineHeight: 22,
    },
    actionRow: {
      flexDirection: 'row',
      marginTop: 3,
    },
    actionRowUser: {
      justifyContent: 'flex-end',
    },
    actionRowAssistant: {
      justifyContent: 'flex-start',
    },
    actionButton: {
      padding: 6,
    },
    dividerRow: {
      alignItems: 'center',
      marginVertical: 10,
    },
    dividerText: {
      fontSize: 12,
      color: colors.textMuted,
    },
  });

// Assistant replies render as markdown (bold, lists, code) to match what
// Claude/ChatGPT's own apps do; user messages stay plain text since people
// don't compose in markdown when typing on a phone. Only the rules that
// come up in normal chat replies are styled — the library's defaults cover
// anything unstyled here (tables, blockquotes, etc).
const createMarkdownStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    body: {
      color: colors.ink,
      fontSize: 16,
    },
    paragraph: {
      marginTop: 0,
      marginBottom: 6,
    },
    code_inline: {
      backgroundColor: colors.surfaceMuted,
      color: colors.ink,
      fontFamily: 'Menlo',
      fontSize: 14,
      paddingHorizontal: 4,
      borderRadius: 4,
    },
    code_block: {
      backgroundColor: colors.surfaceMuted,
      color: colors.ink,
      fontFamily: 'Menlo',
      fontSize: 13,
      padding: 8,
      borderRadius: 8,
    },
    fence: {
      backgroundColor: colors.surfaceMuted,
      color: colors.ink,
      fontFamily: 'Menlo',
      fontSize: 13,
      padding: 8,
      borderRadius: 8,
    },
    bullet_list: {
      marginBottom: 6,
    },
    ordered_list: {
      marginBottom: 6,
    },
  });
