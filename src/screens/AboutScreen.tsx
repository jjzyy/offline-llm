import React, { useMemo } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text } from 'react-native';
import { useTheme } from '../theme/useTheme';
import type { ThemeColors } from '../theme/colors';

export function AboutScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Offline LLM</Text>
        <Text style={styles.paragraph}>
          Every conversation in this app is generated entirely on hardware you own — this
          device, or, if you choose to set one up, a Mac on your own Wi-Fi network. There is no
          account, no login, and no third-party server in the loop at any point — not during
          setup, not while you're chatting, and not afterward.
        </Text>

        <Text style={styles.heading}>What "on-device" actually means here</Text>
        <Text style={styles.paragraph}>
          The only network requests this app ever makes are the one-time download of a model
          file from Hugging Face when you install a model, and, only if you've configured a
          remote connection, the messages sent to your own Mac over your own network to generate
          a reply. Nothing you type, and nothing a model generates, is ever sent to a server you
          don't own or control.
        </Text>
        <Text style={styles.heading}>About the remote (Mac) option</Text>
        <Text style={styles.paragraph}>
          Model Manager lets you optionally point this app at a copy of llama.cpp or Ollama
          running on a Mac you own, on the same local network, so you can use a larger model
          than a phone can hold. That connection stays entirely on your network — nothing routes
          through the internet or through any server of ours. It's off by default, and only
          active when you've configured an address yourself.
        </Text>

        <Text style={styles.heading}>How this differs from "we won't train on your data"</Text>
        <Text style={styles.paragraph}>
          Most hosted AI assistants let you opt out of having your conversations used for
          training. That stops your data from shaping a future model, but it doesn't stop your
          conversation from being sent to and briefly processed on that company's servers —
          for abuse monitoring, safety review, or simple request handling. This app has no
          server to send anything to, so that distinction doesn't apply here at all.
        </Text>

        <Text style={styles.heading}>What is stored, and where</Text>
        <Text style={styles.paragraph}>
          Conversations are stored in a local database on this device, excluded from
          iCloud/iTunes backup. Downloaded models are stored as files on this device, also
          excluded from backup. Nothing is synced, uploaded, or shared automatically. "Delete
          Everything" in Settings erases all of it permanently, in one step.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingHorizontal: 20,
      paddingVertical: 20,
    },
    title: {
      fontSize: 24,
      fontWeight: '700',
      color: colors.inkStrong,
      marginBottom: 16,
    },
    heading: {
      fontSize: 15,
      fontWeight: '700',
      color: colors.inkStrong,
      marginTop: 20,
      marginBottom: 6,
    },
    paragraph: {
      fontSize: 14,
      color: colors.textSecondary,
      lineHeight: 21,
    },
  });
