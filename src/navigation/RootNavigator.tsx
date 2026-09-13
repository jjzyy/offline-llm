import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ConversationListScreen } from '../screens/ConversationListScreen';
import { ModelManagerScreen } from '../screens/ModelManagerScreen';
import { ChatScreen } from '../screens/ChatScreen';
import type { RootStackParamList } from '../types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  return (
    <NavigationContainer>
      <Stack.Navigator initialRouteName="ConversationList">
        <Stack.Screen
          name="ConversationList"
          component={ConversationListScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="ModelManager"
          component={ModelManagerScreen}
          options={{ title: 'Choose a Model' }}
        />
        <Stack.Screen
          name="Chat"
          component={ChatScreen}
          options={{ title: 'Chat' }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
