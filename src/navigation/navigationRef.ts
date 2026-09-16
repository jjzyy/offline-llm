import { createNavigationContainerRef } from '@react-navigation/native';
import type { RootStackParamList } from '../types';

// The sidebar is mounted once at the top level (a sibling of the stack
// navigator, not inside any one screen) so it can stay open across screen
// changes — that means it can't use the useNavigation() hook, which only
// works inside a screen actually rendered by a Navigator. A ref attached to
// NavigationContainer lets it navigate from outside that tree instead.
export const navigationRef = createNavigationContainerRef<RootStackParamList>();
