import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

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
  const insets = useSafeAreaInsets();

  // Populate the input with the message being edited each time a new one
  // starts (keyed off its id, not content, so re-editing the same message
  // after typing doesn't stomp on what's already there).
  useEffect(() => {
    if (editingMessage) {
      setText(editingMessage.content);
    }
  }, [editingMessage]);

  const handleSend = () => {
    const trimmed = text.trim();
    if (!trimmed || isGenerating) {
      return;
    }
    if (editingMessage) {
      onSaveEdit?.(editingMessage.id, trimmed);
    } else {
      onSend(trimmed);
    }
    setText('');
  };

  const handleCancelEdit = () => {
    setText('');
    onCancelEdit?.();
  };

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
      <View style={styles.container}>
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder="Message"
          placeholderTextColor="#9CA3AF"
          multiline
          editable={!isGenerating}
        />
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

const styles = StyleSheet.create({
  editBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#EFF6FF',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#D1D5DB',
  },
  editBannerText: {
    fontSize: 12,
    color: '#2F6FED',
    fontWeight: '600',
  },
  editBannerCancel: {
    fontSize: 12,
    color: '#6B7280',
  },
  container: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
  },
  input: {
    flex: 1,
    maxHeight: 120,
    borderRadius: 18,
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16,
    color: '#111827',
  },
  sendButton: {
    marginLeft: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 18,
    backgroundColor: '#2F6FED',
  },
  sendButtonDisabled: {
    backgroundColor: '#A9C1F5',
  },
  sendText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  stopButton: {
    marginLeft: 8,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#2F6FED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopSquare: {
    width: 12,
    height: 12,
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
  },
});
