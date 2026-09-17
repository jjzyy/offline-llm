import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  DEFAULT_SYSTEM_PROMPT,
  DEFAULT_TEMPERATURE,
  getSystemPrompt,
  getTemperature,
  setSystemPrompt,
  setTemperature,
} from '../services/preferences';
import { deleteAllConversations } from '../services/conversationStore';
import { deleteAllInstalledModels } from '../services/modelStore';
import { useTheme } from '../theme/useTheme';
import type { ThemeColors } from '../theme/colors';
import type { RootStackParamList } from '../types';

type Navigation = NativeStackNavigationProp<RootStackParamList, 'Settings'>;

const TEMPERATURE_PRESETS: { label: string; value: number; description: string }[] = [
  { label: 'Focused', value: 0.3, description: 'More predictable, sticks close to the obvious answer' },
  { label: 'Balanced', value: DEFAULT_TEMPERATURE, description: 'The default — a reasonable middle ground' },
  { label: 'Creative', value: 1.0, description: 'More varied, more prone to going off track' },
];

export function SettingsScreen() {
  const navigation = useNavigation<Navigation>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [temperature, setTemperatureState] = useState(DEFAULT_TEMPERATURE);
  const [systemPrompt, setSystemPromptState] = useState(DEFAULT_SYSTEM_PROMPT);

  useEffect(() => {
    getTemperature().then(setTemperatureState);
    getSystemPrompt().then(setSystemPromptState);
  }, []);

  const handleSelect = async (value: number) => {
    setTemperatureState(value);
    await setTemperature(value);
  };

  const handleSystemPromptBlur = async () => {
    const trimmed = systemPrompt.trim();
    if (!trimmed) {
      // An empty prompt isn't a real choice, it's an accidental clear —
      // fall back to the default rather than silently sending no system
      // prompt at all, which would undo D29's hallucination mitigation.
      setSystemPromptState(DEFAULT_SYSTEM_PROMPT);
      await setSystemPrompt(DEFAULT_SYSTEM_PROMPT);
      return;
    }
    await setSystemPrompt(trimmed);
  };

  const handleResetSystemPrompt = async () => {
    setSystemPromptState(DEFAULT_SYSTEM_PROMPT);
    await setSystemPrompt(DEFAULT_SYSTEM_PROMPT);
  };

  const handleDeleteEverything = () => {
    Alert.alert(
      'Delete everything',
      'Permanently erase every conversation and downloaded model from this device. This can’t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete everything',
          style: 'destructive',
          onPress: async () => {
            await Promise.all([deleteAllConversations(), deleteAllInstalledModels()]);
            // Reset to Chat, not straight to Model Manager — Chat's own
            // "New Chat" landing state already knows to forward to Model
            // Manager when nothing is installed (see ChatScreen's init
            // effect), so this doesn't need to duplicate that decision,
            // and it keeps Chat as the one true base of the stack rather
            // than letting Model Manager become it after a wipe.
            navigation.reset({
              index: 0,
              routes: [{ name: 'Chat', params: {} }],
            });
          },
        },
      ],
    );
  };

  const selectedPreset = TEMPERATURE_PRESETS.find(p => Math.abs(p.value - temperature) < 0.01);

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sectionHeading}>RESPONSE STYLE</Text>
        <View style={styles.card}>
          <Text style={styles.cardDescription}>
            Controls how predictable vs. varied replies are. Applies to new messages — doesn't
            change anything already sent.
          </Text>
          <View style={styles.presetRow}>
            {TEMPERATURE_PRESETS.map(preset => {
              const selected = Math.abs(preset.value - temperature) < 0.01;
              return (
                <TouchableOpacity
                  key={preset.label}
                  style={[styles.presetButton, selected && styles.presetButtonSelected]}
                  onPress={() => handleSelect(preset.value)}
                >
                  <Text style={[styles.presetLabel, selected && styles.presetLabelSelected]}>
                    {preset.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {selectedPreset ? (
            <Text style={styles.presetDescription}>{selectedPreset.description}</Text>
          ) : null}
          <TouchableOpacity
            style={styles.advancedButton}
            onPress={() => navigation.navigate('AdvancedSettings')}
          >
            <Text style={styles.advancedButtonText}>Advanced</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionHeading}>SYSTEM PROMPT</Text>
        <View style={styles.card}>
          <Text style={styles.cardDescription}>
            Instructions sent before every message, shaping how the model behaves. The default
            asks it to admit uncertainty instead of guessing (see the Decision Log's D29).
          </Text>
          <TextInput
            style={styles.systemPromptInput}
            value={systemPrompt}
            onChangeText={setSystemPromptState}
            onBlur={handleSystemPromptBlur}
            multiline
            textAlignVertical="top"
          />
          <TouchableOpacity style={styles.advancedButton} onPress={handleResetSystemPrompt}>
            <Text style={styles.advancedButtonText}>Reset to default</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionHeading}>SECURITY</Text>
        <View style={styles.card}>
          <View style={[styles.row, styles.rowDisabled]}>
            <Text style={styles.rowText}>Require Face ID or passcode to open</Text>
            <Text style={styles.comingSoon}>Coming soon</Text>
          </View>
          <Text style={styles.cardFootnote}>
            Not implemented yet — needs a native biometrics library this project doesn't include
            yet. Listed here so the setting has a home once it's built, rather than shipping a
            toggle that looks like it locks the app but doesn't.
          </Text>
        </View>

        <Text style={styles.sectionHeading}>GENERAL</Text>
        <View style={styles.card}>
          <TouchableOpacity style={styles.row} onPress={() => navigation.navigate('ModelManager')}>
            <Text style={styles.rowText}>Model Manager</Text>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>
          <View style={styles.rowDivider} />
          <TouchableOpacity style={styles.row} onPress={() => navigation.navigate('About')}>
            <Text style={styles.rowText}>About</Text>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>
          <View style={styles.rowDivider} />
          <TouchableOpacity style={styles.row} onPress={handleDeleteEverything}>
            <Text style={[styles.rowText, styles.rowTextDanger]}>Delete Everything</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingHorizontal: 16,
      paddingTop: 20,
      paddingBottom: 32,
    },
    sectionHeading: {
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: 0.6,
      color: colors.textMuted,
      marginBottom: 8,
      marginTop: 20,
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 12,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      padding: 14,
    },
    cardDescription: {
      fontSize: 13,
      color: colors.textSecondary,
      lineHeight: 18,
      marginBottom: 12,
    },
    cardFootnote: {
      fontSize: 12,
      color: colors.textMuted,
      lineHeight: 17,
      marginTop: 10,
    },
    presetRow: {
      flexDirection: 'row',
    },
    presetButton: {
      flex: 1,
      paddingVertical: 10,
      marginRight: 8,
      borderRadius: 10,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.borderMuted,
      alignItems: 'center',
    },
    presetButtonSelected: {
      backgroundColor: colors.accent,
      borderColor: colors.accent,
    },
    presetLabel: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    presetLabelSelected: {
      color: colors.accentText,
    },
    presetDescription: {
      fontSize: 12,
      color: colors.textMuted,
      marginTop: 10,
    },
    systemPromptInput: {
      minHeight: 90,
      borderRadius: 10,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.borderMuted,
      backgroundColor: colors.surfaceMuted,
      padding: 10,
      fontSize: 13,
      color: colors.ink,
      marginTop: 4,
      marginBottom: 12,
    },
    advancedButton: {
      alignSelf: 'flex-start',
      marginTop: 12,
      paddingVertical: 6,
      paddingHorizontal: 12,
      borderRadius: 8,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.borderMuted,
    },
    advancedButtonText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 4,
    },
    rowDisabled: {
      opacity: 0.5,
    },
    rowDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
      marginVertical: 10,
    },
    rowText: {
      fontSize: 15,
      color: colors.ink,
      flex: 1,
      marginRight: 8,
    },
    rowTextDanger: {
      color: colors.danger,
    },
    chevron: {
      fontSize: 18,
      color: colors.textMuted,
    },
    comingSoon: {
      fontSize: 12,
      color: colors.textMuted,
    },
  });
