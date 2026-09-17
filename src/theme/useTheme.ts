import { useSyncExternalStore } from 'react';
import { useColorScheme } from 'react-native';
import { darkColors, lightColors, type ThemeColors } from './colors';
import { getSnapshot, subscribe } from '../services/themePreferenceStore';

export function useTheme(): { colors: ThemeColors; isDark: boolean } {
  const preference = useSyncExternalStore(subscribe, getSnapshot);
  const systemScheme = useColorScheme();
  const isDark = preference === 'system' ? systemScheme === 'dark' : preference === 'dark';
  return { colors: isDark ? darkColors : lightColors, isDark };
}
