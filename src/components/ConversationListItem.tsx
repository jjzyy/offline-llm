import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { Conversation } from '../types';
import { useTheme } from '../theme/useTheme';
import type { ThemeColors } from '../theme/colors';

export function ConversationListItem({
  conversation,
  onPress,
  onLongPress,
}: {
  conversation: Conversation;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const date = new Date(conversation.updatedAt);
  const dateLabel = date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });

  return (
    <TouchableOpacity style={styles.row} onPress={onPress} onLongPress={onLongPress}>
      <View style={styles.textColumn}>
        <Text style={styles.title} numberOfLines={1}>
          {conversation.title}
        </Text>
      </View>
      <Text style={styles.date}>{dateLabel}</Text>
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 14,
      paddingHorizontal: 16,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      backgroundColor: colors.background,
    },
    textColumn: {
      flex: 1,
      marginRight: 8,
    },
    title: {
      fontSize: 16,
      color: colors.ink,
      fontWeight: '500',
    },
    date: {
      fontSize: 13,
      color: colors.textMuted,
    },
  });
