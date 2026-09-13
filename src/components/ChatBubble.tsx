import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ChatMessage } from '../types';

export function ChatBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === 'user';
  return (
    <View style={[styles.row, isUser ? styles.rowUser : styles.rowAssistant]}>
      <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleAssistant]}>
        <Text style={isUser ? styles.textUser : styles.textAssistant}>
          {message.content}
        </Text>
      </View>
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
  bubble: {
    maxWidth: '80%',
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
  dividerRow: {
    alignItems: 'center',
    marginVertical: 10,
  },
  dividerText: {
    fontSize: 12,
    color: '#9CA3AF',
  },
});
