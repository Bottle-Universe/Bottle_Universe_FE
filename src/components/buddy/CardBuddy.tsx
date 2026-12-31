// 카드 귀퉁이에 선 길잡이 — 카드가 놓이면 손을 흔들고, 누르면 폴짝 뛴다(프로필 탭의 내 취향).
import React, { useContext, useEffect } from 'react';
import { Animated, Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useBU } from '../../state/store';
import { Leaving } from '../Motion';
import { Buddy } from './Buddy';
import { cheer, useLife, wave } from './motion';
import { FOOT, SIDE, TOP, path } from './spots';

const U = 46, AT = { x: SIDE * U, y: TOP * U, u: U }, STAND = path(AT, AT), REST = new Animated.Value(1);
export const CARD_BUDDY = { width: SIDE * U * 2, height: (TOP + FOOT) * U };
const HELLO_MS = 640; // 화면이 다 나타난 다음에 인사한다

export function CardBuddy() {
  useLife(!useBU().st.page && !useContext(Leaving)); // 다른 화면에 덮여 있는 동안에는 쉰다
  useEffect(() => { const timer = setTimeout(wave, HELLO_MS); return () => clearTimeout(timer); }, []);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={CARD_BUDDY}>
      <Buddy path={STAND} go={REST} />
      <Pressable accessible={false} onPress={() => { Haptics.selectionAsync().catch(() => {}); cheer(); }} style={{ flex: 1 }} />
    </View>
  );
}
