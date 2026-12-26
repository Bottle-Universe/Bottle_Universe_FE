// 하늘과 추천 리스트를 오가는 길잡이 — 우주 화면에서 누르면 하늘에 있던 자리에서 뛰어올라 리스트의 머리에 앉고,
// 리스트를 닫으면 사라지는 화면 위로 되돌아 나와 하늘에 떠 안긴다. 앉아 있는 동안에는 목록 안의 그림(ListHead)이 이어받는다.
// 그림을 다시 불러오느라 비는 순간이 없도록, 우주 탭에서는 보이지 않게 그려 둔다.
import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { BU } from '../../data/bottles';
import { useBU } from '../../state/store';
import { SHEET_WAIT_MS } from '../Motion';
import { Buddy } from './Buddy';
import { drop, land, useLife } from './motion';
import { useSkySpot } from './place';
import { isSeated, rolled, sit, useFlying } from './seat';
import { AWAY_MS, HOME_MS, join, wayAway, wayHome, whereIs } from './spots';
import type { Path } from './spots';

// 목록이 넘어가 있는 만큼(rolled)은 앉을 때까지 스르르 더해지고, 떠나면서 스르르 빠진다. 다시 그리지 않아, 움직이는 도중에 옛 자리로 튀지 않는다
const KS = Array.from({ length: 13 }, (_, i) => i / 12);
const Air = React.memo(function Air({ way, go }: { way: Path; go: Animated.Value }) {
  const shift = useMemo(() => [{ translateY: Animated.multiply(rolled, go.interpolate({ inputRange: [...KS, ...KS.slice(1).map((k) => k + 1)], outputRange: [...KS.map((k) => k * k), ...KS.slice(1).map((k) => (1 - k) ** 3)] })) }], [go]);
  return <Animated.View style={{ transform: shift }}><Buddy path={way} go={go} /></Animated.View>;
});

export function ListBuddy() {
  const { st, set } = useBU();
  const at = whereIs(st), flying = useFlying(), { spot } = useSkySpot(BU.tastedList().length === 0);
  const go = useRef(new Animated.Value(0)).current; // 0 하늘 → 1 리스트 → 2 다시 하늘
  const way = useMemo(() => join(wayAway(spot), wayHome(spot)), [spot]);
  useLayoutEffect(() => {
    if (at === 'sky') { // 하늘의 길잡이가 그린다
      go.setValue(0); sit(false);
      if (st.withGuide) set({ withGuide: false });
      return;
    }
    const home = at === 'home', ms = home ? HOME_MS : AWAY_MS;
    const toValue = !home ? 1 : isSeated() ? 2 : 0; // 앉기 전에 닫으면 온 길을 되돌아간다
    if (!home) sit(false);
    const fly = Animated.timing(go, { toValue, duration: ms, delay: home ? 0 : SHEET_WAIT_MS, easing: Easing.linear, useNativeDriver: true }); // 갈 때는 리스트와 함께 출발한다
    fly.start(({ finished }) => {
      if (!finished) return;
      if (home) set({ withGuide: false }); else { land(); sit(true); }
    });
    if (home) drop();
    const timer = home ? setTimeout(land, ms * 0.56) : undefined; // 용수철에 안기는 순간
    return () => { fly.stop(); clearTimeout(timer); };
  }, [at]); // eslint-disable-line react-hooks/exhaustive-deps
  useLife(at === 'list' && st.page === 'bottleguide');
  if (st.introOn || st.tab !== 'universe') return null;
  // 보이고 숨는 것은 네이티브 값이 아니라 이 스타일로 정한다 — 하늘의 길잡이, 목록 안의 길잡이와 같은 순간에 바뀌어야 한다
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { zIndex: 5, opacity: flying ? 1 : 0 }]}>
      <Air way={way} go={go} />
    </View>
  );
}
