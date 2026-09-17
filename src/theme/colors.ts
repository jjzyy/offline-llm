// Quiet Graphite — the palette validated in the style-direction mockups.
// Structural rule carried over from those mockups: `accent` is a single
// near-monochrome ink tone (not a saturated brand color), used sparingly —
// send button, active states, progress fill. `danger`/`warning` are kept
// separate from `accent` since they're semantic, not decorative.
export type ThemeColors = {
  background: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  borderMuted: string;
  ink: string;
  inkStrong: string;
  textSecondary: string;
  textMuted: string;
  placeholder: string;
  accent: string;
  accentText: string;
  danger: string;
  dangerMuted: string;
  warning: string;
  overlay: string;
};

export const lightColors: ThemeColors = {
  background: '#F8F7F4',
  surface: '#FFFFFF',
  surfaceMuted: '#EEECE4',
  border: '#E8E6DF',
  borderMuted: '#E1DFD5',
  ink: '#23221F',
  inkStrong: '#1B1A17',
  textSecondary: '#57554F',
  textMuted: '#8B8878',
  placeholder: '#A6A395',
  accent: '#23221F',
  accentText: '#F8F7F4',
  danger: '#DC2626',
  dangerMuted: '#F1D9D6',
  warning: '#B45309',
  overlay: 'rgba(20,19,15,0.4)',
};

// Surface/border steps widened from the original mockup values — those were
// close enough to `background` to read fine in an isolated phone-frame
// mockup, but on a real device, card edges on Settings/Model Manager (a
// hairline `border` around a `surface` block barely lighter than
// `background`) were nearly invisible. iOS's own dark mode uses a similar
// jump (systemBackground #000000 -> secondarySystemBackground #1C1C1E) —
// matched that scale here instead of a subtle +3-per-channel step.
export const darkColors: ThemeColors = {
  background: '#181715',
  surface: '#242220',
  surfaceMuted: '#2E2B26',
  border: '#3D3930',
  borderMuted: '#4A453B',
  ink: '#EDEBE4',
  inkStrong: '#F3F2EC',
  textSecondary: '#B8B5A9',
  textMuted: '#948F80',
  placeholder: '#6E6B60',
  accent: '#EDEBE4',
  accentText: '#181715',
  danger: '#F87171',
  dangerMuted: '#3A2321',
  warning: '#FBBF24',
  overlay: 'rgba(0,0,0,0.55)',
};
