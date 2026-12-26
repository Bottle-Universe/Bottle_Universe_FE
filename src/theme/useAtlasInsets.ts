import { Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// 화면 하나의 너비 — 웹은 휴대폰 너비로 고정해 보여 준다(App.tsx)
export const useScreenWidth = () => Math.min(useWindowDimensions().width, Platform.OS === 'web' ? 402 : Infinity);

// Wide, short iOS displays can show the clock along the upper right edge.
export function useAtlasInsets() {
  const { width, height } = useWindowDimensions();
  const { top, bottom, right } = useSafeAreaInsets();
  const sideClock = Platform.OS === 'ios' && width >= 430 && height < 730;
  return {
    headerTop: Math.max(sideClock ? 64 : 48, top + 10),
    headerRight: Math.max(right, sideClock ? 64 : 0),
    bottom: Math.max(14, bottom),
  };
}
