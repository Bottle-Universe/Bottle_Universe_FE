// 하늘과 탐색 탭을 오가는 길잡이 — 우주 화면에서 길잡이나 탐색 탭을 누르면 하늘에 있던 자리에서 뛰어올라 탐색 탭의 머리에 앉고,
// 우주로 돌아가면 사라지는 화면 위로 되돌아 나와 하늘에 떠 안긴다. 앉아 있는 동안에는 목록 안의 그림(ListHead)이 이어받는다.
// 그림을 다시 불러오느라 비는 순간이 없도록, 두 탭에서는 보이지 않을 때도 그려 둔다.
import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { BU } from '../../data/bottles';
import { useBU } from '../../state/store';
import { useAtlasInsets } from '../../theme/useAtlasInsets';
import { motionReduced } from '../Motion';
import { Buddy } from './Buddy';
import { drop, ground, land, leap, useLife } from './motion';
import { useSkySpot } from './place';
import { isSeated, perch, rolled, sit, useFlying } from './seat';
import { AWAY_MS, HOME_MS, inSky, join, seatOf, wayAway, wayHome, whereIs } from './spots';
import type { Path } from './spots';

// 큰 화면이 놓이는 동안에는 네이티브 애니메이션도 멈춘다. 탐색 탭이 놓이기를 조금 기다렸다 뛴다
const WAIT_MS = 40;
// 목록이 넘어가 있는 만큼(rolled)은 앉을 때까지 스르르 더해지고, 떠나면서 스르르 빠진다. 다시 그리지 않아, 움직이는 도중에 옛 자리로 튀지 않는다
const KS = Array.from({ length: 13 }, (_, i) => i / 12);
const Air = React.memo(function Air({ way, go }: { way: Path; go: Animated.Value }) {
  const shift = useMemo(() => [{ translateY: Animated.multiply(rolled, go.interpolate({ inputRange: [...KS, ...KS.slice(1).map((k) => k + 1)], outputRange: [...KS.map((k) => k * k), ...KS.slice(1).map((k) => (1 - k) ** 3)] })) }], [go]);
  return <Animated.View style={{ transform: shift }}><Buddy path={way} go={go} /></Animated.View>;
});

export function ListBuddy() {
  const { st, set } = useBU(), { headerTop } = useAtlasInsets();
  const at = whereIs(st), flying = useFlying(), { spot } = useSkySpot(BU.tastedList().length === 0);
  const go = useRef(new Animated.Value(0)).current; // 0 하늘 → 1 탐색 탭 → 2 다시 하늘
  const way = useMemo(() => { const seat = seatOf(headerTop); return join(wayAway(spot, seat), wayHome(spot, seat)); }, [spot, headerTop]);
  const was = useRef<'sky' | 'home' | 'away'>('away'); // 조금 전에 있던 곳
  useLayoutEffect(() => {
    if (at === 'sky') { // 하늘의 길잡이가 그린다
      go.setValue(0); sit(false); ground();
      if (st.homing) set({ homing: false });
      return;
    }
    const home = at === 'home', ms = home ? HOME_MS : AWAY_MS;
    // 하늘에 나와 있던 길잡이만 뛰어온다. 다른 탭에서 왔거나 별의 카드를 보고 있었으면 앉은 채로 맞는다
    if (!home && (motionReduced() || !(was.current === 'home' || (was.current === 'sky' && perch.here)))) { go.setValue(1); sit(true); return; }
    const toValue = !home ? 1 : isSeated() ? 2 : 0; // 앉기 전에 돌아가면 온 길을 되돌아간다
    if (!home) { sit(false); leap(); }
    const fly = Animated.timing(go, { toValue, duration: ms, delay: home ? 0 : WAIT_MS, easing: Easing.linear, useNativeDriver: true });
    fly.start(({ finished }) => {
      if (!finished) return;
      if (home) set({ homing: false }); else { land(); sit(true); }
    });
    if (home) drop();
    const timer = home ? setTimeout(land, ms * 0.56) : undefined; // 용수철에 안기는 순간
    return () => { fly.stop(); clearTimeout(timer); };
  }, [at]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { was.current = at === 'home' ? 'home' : inSky(st) ? 'sky' : 'away'; });
  useLife(at === 'list' && !st.page && st.finding !== 'name');
  if (st.introOn || (st.tab !== 'universe' && st.tab !== 'find')) return null;
  // 보이고 숨는 것은 네이티브 값이 아니라 이 스타일로 정한다 — 하늘의 길잡이, 목록 안의 길잡이와 같은 순간에 바뀌어야 한다
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { zIndex: 5, opacity: flying ? 1 : 0 }]}>
      <Air way={way} go={go} />
    </View>
  );
}
