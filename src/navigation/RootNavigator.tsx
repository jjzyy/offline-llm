import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { NavigationContainer, useNavigation } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ModelManagerScreen } from '../screens/ModelManagerScreen';
import { SwitchModelScreen } from '../screens/SwitchModelScreen';
import { ChatScreen } from '../screens/ChatScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { AboutScreen } from '../screens/AboutScreen';
import { AdvancedSettingsScreen } from '../screens/AdvancedSettingsScreen';
import { Sidebar } from '../components/Sidebar';
import { openSidebar } from '../services/sidebarStore';
import { navigationRef } from './navigationRef';
import type { RootStackParamList } from '../types';

const Stack = createNativeStackNavigator<RootStackParamList>();

// The standard "3 lines" menu button — matches Claude/ChatGPT's own header
// pattern. Only Chat gets this: the sidebar's job is switching between
// chats, so it only makes sense as an entry point from the chat itself.
// Everything else (Settings and what's inside it) is a separate area,
// reached through Settings' own modal presentation instead.
function HamburgerButton() {
  return (
    <TouchableOpacity style={styles.hamburgerButton} onPress={openSidebar} hitSlop={8}>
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

export function RootNavigator() {
  return (
    <NavigationContainer ref={navigationRef}>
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
          options={{ title: 'Model Manager' }}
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
        <Stack.Screen name="About" component={AboutScreen} options={{ title: 'About' }} />
        <Stack.Screen
          name="SwitchModel"
          component={SwitchModelScreen}
          options={{ title: 'Switch Model' }}
        />
        <Stack.Screen
          name="AdvancedSettings"
          component={AdvancedSettingsScreen}
          options={{ title: 'Advanced' }}
        />
      </Stack.Navigator>
      <Sidebar />
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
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
    backgroundColor: '#111827',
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
    backgroundColor: '#111827',
  },
  closeLineA: {
    transform: [{ rotate: '45deg' }],
  },
  closeLineB: {
    transform: [{ rotate: '-45deg' }],
  },
});
