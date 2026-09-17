import React, { useEffect, useMemo, useState } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import {
  DEFAULT_MAX_RESPONSE_TOKENS,
  DEFAULT_SAMPLING,
  getMaxResponseTokens,
  getSamplingParams,
  setMaxResponseTokens,
  setSamplingParam,
  type SamplingParams,
} from '../services/preferences';
import { useTheme } from '../theme/useTheme';
import type { ThemeColors } from '../theme/colors';

const MAX_RESPONSE_TOKENS_MIN = 128;
const MAX_RESPONSE_TOKENS_MAX = 4096;
const MAX_RESPONSE_TOKENS_STEP = 128;

type FieldConfig = {
  key: keyof SamplingParams;
  label: string;
  description: string;
  min: number;
  max: number;
  step: number;
  decimals: number;
};

// Beyond temperature and top_k (the two knobs the simple preset picker
// touches), these are the other llama.cpp sampling parameters that
// actually change response character enough to be worth exposing:
//   - top_p (nucleus sampling): caps the token pool to the smallest set
//     whose combined probability crosses this threshold.
//   - min_p: a more modern alternative/complement to top_p — drops any
//     token below this fraction of the most likely token's probability.
//     Often recommended over top_p alone in current llama.cpp guidance.
//   - repeat penalty: discourages the model from repeating itself, which
//     matters most on the smaller model tiers most prone to looping.
// Left out as not worth the UI complexity for a chat app: mirostat (a
// whole alternate sampling mode), DRY repetition control (more knobs for
// the same problem repeat penalty already covers), and seed (determinism
// isn't a feature this app promises).
const FIELDS: FieldConfig[] = [
  {
    key: 'temperature',
    label: 'Temperature',
    description: 'Randomness in token selection. Higher = more varied, lower = more deterministic.',
    min: 0,
    max: 2,
    step: 0.1,
    decimals: 1,
  },
  {
    key: 'topK',
    label: 'Top K',
    description: 'Only consider the K most likely next tokens at each step.',
    min: 1,
    max: 100,
    step: 5,
    decimals: 0,
  },
  {
    key: 'topP',
    label: 'Top P',
    description: 'Only consider tokens whose combined probability crosses this threshold.',
    min: 0.1,
    max: 1,
    step: 0.05,
    decimals: 2,
  },
  {
    key: 'minP',
    label: 'Min P',
    description: "Drop tokens below this fraction of the most likely token's probability.",
    min: 0,
    max: 0.5,
    step: 0.05,
    decimals: 2,
  },
  {
    key: 'repeatPenalty',
    label: 'Repeat Penalty',
    description: 'Discourages repeating the same phrases. 1.0 = no penalty.',
    min: 1,
    max: 2,
    step: 0.05,
    decimals: 2,
  },
];

export function AdvancedSettingsScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [sampling, setSampling] = useState<SamplingParams>(DEFAULT_SAMPLING);
  const [maxResponseTokens, setMaxResponseTokensState] = useState(DEFAULT_MAX_RESPONSE_TOKENS);

  useEffect(() => {
    getSamplingParams().then(setSampling);
    getMaxResponseTokens().then(setMaxResponseTokensState);
  }, []);

  const adjust = async (field: FieldConfig, delta: number) => {
    const current = sampling[field.key];
    const next = Math.min(field.max, Math.max(field.min, round(current + delta, field.decimals)));
    setSampling(prev => ({ ...prev, [field.key]: next }));
    await setSamplingParam(field.key, next);
  };

  const adjustMaxResponseTokens = async (delta: number) => {
    const next = Math.min(
      MAX_RESPONSE_TOKENS_MAX,
      Math.max(MAX_RESPONSE_TOKENS_MIN, maxResponseTokens + delta),
    );
    setMaxResponseTokensState(next);
    await setMaxResponseTokens(next);
  };

  const handleReset = async () => {
    setSampling(DEFAULT_SAMPLING);
    setMaxResponseTokensState(DEFAULT_MAX_RESPONSE_TOKENS);
    await Promise.all([
      ...FIELDS.map(field => setSamplingParam(field.key, DEFAULT_SAMPLING[field.key])),
      setMaxResponseTokens(DEFAULT_MAX_RESPONSE_TOKENS),
    ]);
  };

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.intro}>
          Precise control over how replies are generated. Most people never need this — the three
          presets on the Settings screen cover it.
        </Text>

        <View style={styles.card}>
          {FIELDS.map((field, index) => (
            <View key={field.key}>
              {index > 0 ? <View style={styles.divider} /> : null}
              <View style={styles.fieldRow}>
                <View style={styles.fieldTextColumn}>
                  <Text style={styles.fieldLabel}>{field.label}</Text>
                  <Text style={styles.fieldDescription}>{field.description}</Text>
                </View>
                <View style={styles.stepper}>
                  <TouchableOpacity
                    style={styles.stepperButton}
                    onPress={() => adjust(field, -field.step)}
                  >
                    <Text style={styles.stepperButtonText}>−</Text>
                  </TouchableOpacity>
                  <Text style={styles.stepperValue}>
                    {sampling[field.key].toFixed(field.decimals)}
                  </Text>
                  <TouchableOpacity
                    style={styles.stepperButton}
                    onPress={() => adjust(field, field.step)}
                  >
                    <Text style={styles.stepperButtonText}>+</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          ))}
        </View>

        <Text style={styles.sectionHeading}>GENERATION LENGTH</Text>
        <View style={styles.card}>
          <View style={styles.fieldRow}>
            <View style={styles.fieldTextColumn}>
              <Text style={styles.fieldLabel}>Max response length</Text>
              <Text style={styles.fieldDescription}>
                Tokens a reply can use before it's cut off — roughly 0.75 words per token.
              </Text>
            </View>
            <View style={styles.stepper}>
              <TouchableOpacity
                style={styles.stepperButton}
                onPress={() => adjustMaxResponseTokens(-MAX_RESPONSE_TOKENS_STEP)}
              >
                <Text style={styles.stepperButtonText}>−</Text>
              </TouchableOpacity>
              <Text style={styles.stepperValue}>{maxResponseTokens}</Text>
              <TouchableOpacity
                style={styles.stepperButton}
                onPress={() => adjustMaxResponseTokens(MAX_RESPONSE_TOKENS_STEP)}
              >
                <Text style={styles.stepperButtonText}>+</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <TouchableOpacity style={styles.resetButton} onPress={handleReset}>
          <Text style={styles.resetButtonText}>Reset to defaults</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingHorizontal: 16,
      paddingTop: 16,
      paddingBottom: 32,
    },
    intro: {
      fontSize: 13,
      color: colors.textSecondary,
      lineHeight: 18,
      marginBottom: 16,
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
      paddingHorizontal: 14,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
    },
    fieldRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 14,
    },
    fieldTextColumn: {
      flex: 1,
      marginRight: 12,
    },
    fieldLabel: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.ink,
      marginBottom: 2,
    },
    fieldDescription: {
      fontSize: 12,
      color: colors.textMuted,
      lineHeight: 16,
    },
    stepper: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    stepperButton: {
      width: 28,
      height: 28,
      borderRadius: 14,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.borderMuted,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepperButtonText: {
      fontSize: 16,
      color: colors.textSecondary,
      fontWeight: '600',
    },
    stepperValue: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.ink,
      width: 44,
      textAlign: 'center',
    },
    resetButton: {
      marginTop: 16,
      alignItems: 'center',
      paddingVertical: 10,
    },
    resetButtonText: {
      fontSize: 14,
      color: colors.ink,
      fontWeight: '600',
    },
  });
