// 온보딩의 마지막 장면 — 우주 화면 위에서 첫 별을 직접 눌러 보며 길잡이 별을 만난다.
// 하늘은 우주 탭의 것 그대로이고, 여기서는 안내 글과 버튼만 얹는다.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { C } from '../../theme/tokens';
import { FadePresence, Reveal, motionReduced } from '../Motion';
import { Btn } from '../ui';
import { Serif, Soft } from './parts';
import type { WelcomeLayout } from './layout';
import type { Guide } from '../../data/guides';
import { tr } from '../../i18n';

const AUTO_MS = 9000; // 누르지 않고 머물면 대신 열어 준다
const SLOW_MS = 2500; // 추천이 이보다 늦으면 기다리지 않고 들어갈 수 있게 한다

// 여기를 눌러 보라는 고리 두 개
function TapRings({ x, y }: { x: number; y: number }) {
  const v = useRef([new Animated.Value(0), new Animated.Value(0)]).current;
  useEffect(() => {
    if (motionReduced()) { v[0].setValue(0.35); return; }
    const run = v.map((a, i) => Animated.sequence([Animated.delay(i * 900), Animated.loop(Animated.timing(a, { toValue: 1, duration: 1800, easing: Easing.linear, useNativeDriver: true }))]));
    run.forEach((a) => a.start());
    return () => run.forEach((a) => a.stop());
  }, [v]);
  return (
    <>
      {v.map((a, i) => (
        <Animated.View key={i} style={{ position: 'absolute', left: x - 50, top: y - 50, width: 100, height: 100, borderRadius: 50, borderWidth: 1.4, borderColor: '#ffe2be',
          opacity: a.interpolate({ inputRange: [0, 0.08, 1], outputRange: [0, 0.7, 0] }), transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.32, 1] }) }] }} />
      ))}
    </>
  );
}

// 지금 상황(now)의 글 — 상황이 바뀌면 앞의 글이 옅어지는 사이에 새 글이 떠오른다
type Found = 'wait' | 'some' | 'none';
const FOUND = ['wait', 'some', 'none'] as const;
function Say({ now, style, children }: { now: Found | null; style: StyleProp<ViewStyle>; children: (k: Found) => React.ReactNode }) {
  return <>{FOUND.map((k) => <FadePresence key={k} show={now === k} duration={now === k ? 420 : 260} style={style}>{children(k)}</FadePresence>)}</>;
}

// list = 떠오른 길잡이 별(찾는 중이거나 아직 누르지 않았으면 null), opened = 첫 별을 눌렀는지
export default function WelcomeSky({ show, ready, layout: L, opened, list, onOpen, onDone }: {
  show: boolean; ready: boolean; layout: WelcomeLayout; opened: boolean; list: Guide[] | null; onOpen: () => void; onDone: () => void;
}) {
  const waiting = show && ready && !opened;
  const open = useRef(onOpen);
  open.current = onOpen;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => open.current(), AUTO_MS);
    return () => clearTimeout(timer);
  }, [waiting]);

  const on = show && ready && opened, looking = on && !list;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!looking) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, [looking]);
  const now: Found | null = !on ? null : list ? (list.length ? 'some' : 'none') : slow ? 'wait' : null;
  const words: Record<Found, [string, string]> = {
    wait: [tr('Looking for drinks\nthat taste alike…', '비슷한 맛의 술을\n찾고 있어요…'), tr('Tap your star anytime to see them.', '별을 누르면 언제든 볼 수 있어요.')],
    some: [tr('Drinks that taste alike\nappear nearby.', '비슷한 맛의 술이\n가까이에 떠올라요.'), tr('Taste one and it lights up as yours.', '마셔 보면 빛이 채워져 내 별이 돼요.')],
    none: [tr('This star is where\nyour universe begins.', '이 별에서 내 우주가\n시작돼요.'), tr('More stars bring similar drinks nearby.', '별이 모이면 둘레에 비슷한 술이 떠올라요.')],
  };
  const late = list?.length && !slow ? 1300 : 600; // 떠오르는 별을 다 본 다음에. 이미 떠 있는 버튼은 다시 띄우지 않는다
  const title = (text: string) => <Serif accessibilityRole="header" size={Math.round(L.title * 0.9)} line={Math.round(L.titleLine * 0.9)} style={{ textAlign: 'center' }}>{text}</Serif>;
  const at = { position: 'absolute', left: L.side, right: L.side, top: L.head } as const;
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <FadePresence show={waiting} through duration={360} style={StyleSheet.absoluteFill}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Reveal dy={10} style={at}>{title(tr('Tap your\nfirst star.', '첫 별을\n눌러 보세요.'))}</Reveal>
          <TapRings x={L.w / 2} y={L.h / 2} />
        </View>
      </FadePresence>
      <View pointerEvents="none" accessibilityLiveRegion="polite" style={StyleSheet.absoluteFill}>
        <Say now={now} style={at}>{(k) => <Reveal dy={10}>{title(words[k][0])}</Reveal>}</Say>
      </View>
      <FadePresence show={!!now} through duration={420} style={{ position: 'absolute', left: L.side, right: L.side, bottom: L.bottom }}>
        {/* 글은 버튼 바로 위에 맞춘다 — 두 글이 겹쳐 지나가도 버튼은 움직이지 않게 자리를 차지하지 않는다 */}
        <View pointerEvents="none">
          <Say now={now} style={{ position: 'absolute', left: 0, right: 0, bottom: 16 }}>
            {(k) => <Reveal delay={k === 'some' ? 900 : 300} dy={8}><Soft style={{ textAlign: 'center' }}>{words[k][1]}</Soft></Reveal>}
          </Say>
        </View>
        <Reveal guard delay={late} dy={8}><Btn block label={tr('Enter my universe', '내 우주로 들어가기')} onPress={onDone} /></Reveal>
      </FadePresence>
    </View>
  );
}
