import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import type { ChatMessage } from '../types';

export function ChatBubble({
  message,
  isLastAssistantMessage,
  onRegenerate,
  onEdit,
}: {
  message: ChatMessage;
  isLastAssistantMessage?: boolean;
  onRegenerate?: () => void;
  onEdit?: () => void;
}) {
  const isUser = message.role === 'user';

  return (
    <View style={[styles.row, isUser ? styles.rowUser : styles.rowAssistant]}>
      <View style={isUser ? styles.columnUser : styles.columnAssistant}>
        <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleAssistant]}>
          <Text style={isUser ? styles.textUser : styles.textAssistant}>
            {message.content}
          </Text>
        </View>
        <View style={[styles.actionRow, isUser ? styles.actionRowUser : styles.actionRowAssistant]}>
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
      <View style={styles.editIconLine} />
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
  textAssistant: {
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
  editIconLine: {
    width: 12,
    height: 12,
    borderWidth: 1.4,
    borderColor: '#9CA3AF',
    borderRadius: 2,
    transform: [{ rotate: '45deg' }],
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
