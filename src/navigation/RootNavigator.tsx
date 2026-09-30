import React, { useCallback, useMemo, useSyncExternalStore } from 'react';
import { Keyboard, StyleSheet, TouchableOpacity, View } from 'react-native';
import { NavigationContainer, useNavigation } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ModelManagerScreen } from '../screens/ModelManagerScreen';
import { SwitchModelScreen } from '../screens/SwitchModelScreen';
import { ChatScreen } from '../screens/ChatScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { AboutScreen } from '../screens/AboutScreen';
import { AdvancedSettingsScreen } from '../screens/AdvancedSettingsScreen';
import { AllChatsScreen } from '../screens/AllChatsScreen';
import { Sidebar } from '../components/Sidebar';
import { openSidebar } from '../services/sidebarStore';
import { getSnapshot as getActiveChatSnapshot, subscribe as subscribeActiveChat } from '../services/activeChatStore';
import { navigationRef } from './navigationRef';
import { useTheme } from '../theme/useTheme';
import { darkNavigationTheme, lightNavigationTheme } from '../theme/navigationTheme';
import type { ThemeColors } from '../theme/colors';
import type { RootStackParamList } from '../types';

const Stack = createNativeStackNavigator<RootStackParamList>();

// The standard "3 lines" menu button — matches Claude/ChatGPT's own header
// pattern. Only Chat gets this: the sidebar's job is switching between
// chats, so it only makes sense as an entry point from the chat itself.
// Everything else (Settings and what's inside it) is a separate area,
// reached through Settings' own modal presentation instead.
function HamburgerButton() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  // openSidebar() alone doesn't touch the keyboard — a native-stack header
  // button press doesn't blur the focused TextInput the way tapping
  // outside it normally would, so the keyboard stayed up behind the
  // sidebar until dismissed explicitly.
  const handlePress = useCallback(() => {
    Keyboard.dismiss();
    openSidebar();
  }, []);
  return (
    <TouchableOpacity style={styles.hamburgerButton} onPress={handlePress} hitSlop={8}>
      <View style={styles.hamburgerLine} />
      <View style={styles.hamburgerLine} />
      <View style={styles.hamburgerLine} />
    </TouchableOpacity>
  );
}

function renderHamburgerButton() {
  return <HamburgerButton />;
}

// Settings presents as a modal sheet (see its Stack.Screen options below),
// so it isn't part of the push stack it was reached from — there's no
// "back" screen to reveal by popping, only the sheet to dismiss. A close
// button stands in for the back arrow that native-stack would otherwise
// have no reason to show here.
function CloseButton() {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <TouchableOpacity style={styles.closeButton} onPress={() => navigation.goBack()} hitSlop={8}>
      <View style={styles.closeIconBox}>
        <View style={[styles.closeLine, styles.closeLineA]} />
        <View style={[styles.closeLine, styles.closeLineB]} />
      </View>
    </TouchableOpacity>
  );
}

function renderCloseButton() {
  return <CloseButton />;
}

// AllChatsScreen's own "new chat" entry point (its header puts the
// hamburger on the right instead — see its Stack.Screen options below —
// so this fills the left side instead). isBlankNewChat mirrors the same
// live signal Sidebar's own New Chat button reads (see activeChatStore.ts)
// rather than route params, for the same staleness reason documented
// there.
function NewChatHeaderButton() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const navigation = useNavigation();
  const { isBlankNewChat } = useSyncExternalStore(subscribeActiveChat, getActiveChatSnapshot);
  const handlePress = useCallback(() => {
    if (isBlankNewChat) {
      // Already blank underneath — just pop back to it rather than
      // resetting over a screen that isn't actually changing.
      navigation.goBack();
      return;
    }
    navigationRef.current?.reset({ index: 0, routes: [{ name: 'Chat', params: {} }] });
  }, [isBlankNewChat, navigation]);
  return (
    <TouchableOpacity style={styles.hamburgerButton} onPress={handlePress} hitSlop={8}>
      <View style={styles.plusBar} />
      <View style={[styles.plusBar, styles.plusBarVertical]} />
    </TouchableOpacity>
  );
}

function renderNewChatHeaderButton() {
  return <NewChatHeaderButton />;
}

export function RootNavigator() {
  const { isDark } = useTheme();
  return (
    <NavigationContainer ref={navigationRef} theme={isDark ? darkNavigationTheme : lightNavigationTheme}>
      <Stack.Navigator
        initialRouteName="Chat"
        screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}
      >
        <Stack.Screen
          name="Chat"
          component={ChatScreen}
          // No conversationId: every app launch opens the "New Chat"
          // landing view, matching Claude/ChatGPT — not the last
          // conversation you happened to be in.
          initialParams={{}}
          options={{ title: 'Chat', headerLeft: renderHamburgerButton }}
        />
        <Stack.Screen
          name="ModelManager"
          component={ModelManagerScreen}
          // Reached directly from the sidebar now, as its own entry
          // alongside conversations rather than a row buried in Settings —
          // gets the same "separate area" pageSheet + X treatment as
          // Settings itself for exactly that reason (see the HamburgerButton
          // comment above).
          options={{ title: 'Model Manager', presentation: 'pageSheet', headerLeft: renderCloseButton }}
        />
        <Stack.Screen
          name="Settings"
          component={SettingsScreen}
          // "UIModalPresentationPageSheet" on iOS: a card that covers most
          // of the screen (status bar still visible above it) while the
          // screen underneath stays alive and peeks out at the top edge —
          // makes it read as its own area layered on top, not another page
          // in the same chat-navigation stack.
          options={{ title: 'Settings', presentation: 'pageSheet', headerLeft: renderCloseButton }}
        />
        <Stack.Screen
          name="About"
          component={AboutScreen}
          // Pushed from within the Settings sheet — presenting this as its
          // own stacked pageSheet (rather than a plain horizontal push)
          // keeps every screen in this "settings area" family looking and
          // behaving the same way: X closes this layer, revealing Settings
          // still open underneath it, exactly like Settings' own X reveals
          // Chat.
          options={{ title: 'About', presentation: 'pageSheet', headerLeft: renderCloseButton }}
        />
        <Stack.Screen
          name="SwitchModel"
          component={SwitchModelScreen}
          options={{ title: 'Switch Model' }}
        />
        <Stack.Screen
          name="AdvancedSettings"
          component={AdvancedSettingsScreen}
          options={{ title: 'Advanced', presentation: 'pageSheet', headerLeft: renderCloseButton }}
        />
        <Stack.Screen
          name="AllChats"
          component={AllChatsScreen}
          options={{
            title: 'All Chats',
            headerLeft: renderHamburgerButton,
            headerRight: renderNewChatHeaderButton,
          }}
        />
      </Stack.Navigator>
      <Sidebar />
    </NavigationContainer>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    hamburgerButton: {
      width: 32,
      height: 32,
      // alignItems is the fix for the lines being off-center within this
      // box: without it, the default cross-axis 'stretch' left-aligns each
      // fixed-width line instead of centering it. No negative marginLeft
      // here either — that was overcorrecting past the header's own default
      // inset and pushing the whole button too close to the screen edge.
      alignItems: 'center',
      justifyContent: 'center',
    },
    hamburgerLine: {
      width: 20,
      height: 2,
      borderRadius: 1,
      backgroundColor: colors.ink,
      marginVertical: 2,
    },
    closeButton: {
      width: 32,
      height: 32,
      alignItems: 'center',
      justifyContent: 'center',
    },
    closeIconBox: {
      width: 16,
      height: 16,
    },
    closeLine: {
      position: 'absolute',
      top: 7,
      left: 0,
      width: 16,
      height: 2,
      borderRadius: 1,
      backgroundColor: colors.ink,
    },
    closeLineA: {
      transform: [{ rotate: '45deg' }],
    },
    closeLineB: {
      transform: [{ rotate: '-45deg' }],
    },
    plusBar: {
      position: 'absolute',
      width: 16,
      height: 2,
      borderRadius: 1,
      backgroundColor: colors.ink,
    },
    plusBarVertical: {
      width: 2,
      height: 16,
    },
  });
