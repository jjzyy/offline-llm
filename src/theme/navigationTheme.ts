import { DarkTheme, DefaultTheme, type Theme } from '@react-navigation/native';
import { darkColors, lightColors } from './colors';

// Feeds the same Quiet Graphite tokens into React Navigation's own theme so
// the native-stack header (background, title, border, back-button tint)
// matches every screen underneath it instead of staying pinned to RN
// Navigation's default white/black regardless of system appearance.
export const lightNavigationTheme: Theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: lightColors.background,
    card: lightColors.surface,
    text: lightColors.ink,
    border: lightColors.border,
    primary: lightColors.accent,
  },
};

export const darkNavigationTheme: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: darkColors.background,
    card: darkColors.surface,
    text: darkColors.ink,
    border: darkColors.border,
    primary: darkColors.accent,
  },
};
