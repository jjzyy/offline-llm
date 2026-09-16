import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import Markdown from 'react-native-markdown-display';
import type { ChatMessage } from '../types';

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
  const isUser = message.role === 'user';

  return (
    <View style={[styles.row, isUser ? styles.rowUser : styles.rowAssistant]}>
      <View style={isUser ? styles.columnUser : styles.columnAssistant}>
        <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleAssistant]}>
          {isUser ? (
            <Text style={styles.textUser}>{message.content}</Text>
          ) : isStreaming ? (
            // Markdown re-parses its whole input from scratch on every
            // render — fine once, but re-running that on every single
            // streamed token (against a string that's growing the entire
            // time) starved the JS thread badly enough to visibly stall
            // auto-scroll. Plain text while actively streaming, then a
            // single markdown parse once the message is finalized.
            <Text style={styles.textStreaming}>{message.content}</Text>
          ) : (
            <Markdown style={markdownStyles}>{message.content}</Markdown>
          )}
        </View>
        {isStreaming ? null : (
          <View
            style={[styles.actionRow, isUser ? styles.actionRowUser : styles.actionRowAssistant]}
          >
            <TouchableOpacity
              style={styles.actionButton}
              onPress={() => Clipboard.setString(message.content)}
            >
              <CopyIcon />
            </TouchableOpacity>
            {isUser && onEdit ? (
              <TouchableOpacity style={styles.actionButton} onPress={onEdit}>
                <EditIcon />
              </TouchableOpacity>
            ) : null}
            {!isUser && isLastAssistantMessage && onRegenerate ? (
              <TouchableOpacity style={styles.actionButton} onPress={onRegenerate}>
                <RegenerateIcon />
              </TouchableOpacity>
            ) : null}
          </View>
        )}
      </View>
    </View>
  );
}

function CopyIcon() {
  return (
    <View style={styles.icon}>
      <View style={styles.copyIconBack} />
      <View style={styles.copyIconFront} />
    </View>
  );
}

function EditIcon() {
  return (
    <View style={styles.icon}>
      <View style={styles.pencilContainer}>
        <View style={styles.pencilShaft} />
        <View style={styles.pencilTip} />
      </View>
    </View>
  );
}

function RegenerateIcon() {
  return (
    <View style={styles.icon}>
      <View style={styles.regenerateIconRing} />
    </View>
  );
}

// Divider shown when the live prompt prunes older turns (decision D12) —
// makes the memory boundary visible instead of a silent, confusing gap.
export function PruneDivider() {
  return (
    <View style={styles.dividerRow}>
      <Text style={styles.dividerText}>— earlier messages removed to make room —</Text>
    </View>
  );
}

// Same principle applied to output-length truncation: a reply that hit the
// n_predict cap mid-sentence should say so, not just stop looking finished.
export function TruncatedNotice() {
  return (
    <View style={styles.dividerRow}>
      <Text style={styles.dividerText}>— response cut short, ask it to continue —</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    marginVertical: 4,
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
    alignItems: 'flex-start',
    maxWidth: '80%',
  },
  bubble: {
    borderRadius: 16,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  bubbleUser: {
    backgroundColor: '#2F6FED',
    borderBottomRightRadius: 4,
  },
  bubbleAssistant: {
    backgroundColor: '#E5E7EB',
    borderBottomLeftRadius: 4,
  },
  textUser: {
    color: '#FFFFFF',
    fontSize: 16,
  },
  textStreaming: {
    color: '#111827',
    fontSize: 16,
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
    borderColor: '#9CA3AF',
    top: 0,
    left: 4,
  },
  copyIconFront: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 2,
    borderWidth: 1.4,
    borderColor: '#9CA3AF',
    backgroundColor: '#F3F4F6',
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
    backgroundColor: '#9CA3AF',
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
    borderTopColor: '#9CA3AF',
  },
  regenerateIconRing: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1.6,
    borderColor: '#9CA3AF',
    borderStyle: 'dashed',
  },
  dividerRow: {
    alignItems: 'center',
    marginVertical: 10,
  },
  dividerText: {
    fontSize: 12,
    color: '#9CA3AF',
  },
});

// Assistant replies render as markdown (bold, lists, code) to match what
// Claude/ChatGPT's own apps do; user messages stay plain text since people
// don't compose in markdown when typing on a phone. Only the rules that
// come up in normal chat replies are styled — the library's defaults cover
// anything unstyled here (tables, blockquotes, etc).
const markdownStyles = StyleSheet.create({
  body: {
    color: '#111827',
    fontSize: 16,
  },
  paragraph: {
    marginTop: 0,
    marginBottom: 6,
  },
  code_inline: {
    backgroundColor: '#D1D5DB',
    color: '#111827',
    fontFamily: 'Menlo',
    fontSize: 14,
    paddingHorizontal: 4,
    borderRadius: 4,
  },
  code_block: {
    backgroundColor: '#D1D5DB',
    color: '#111827',
    fontFamily: 'Menlo',
    fontSize: 13,
    padding: 8,
    borderRadius: 8,
  },
  fence: {
    backgroundColor: '#D1D5DB',
    color: '#111827',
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
