import { Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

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
