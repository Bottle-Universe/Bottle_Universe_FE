// 우주 화면의 바틀 길잡이 — 별이 없는 하늘에서는 한가운데에서 말을 걸고, 별이 생기면 오른쪽 아래로 물러나 이름표 없이 작게 떠 있다. 잡아서 다른 자리로 옮길 수 있다.
// 누르면 탐색 탭이 열리고, 길잡이도 함께 뛰어가 그 머리에 앉는다. 떠나 있는 동안의 그림은 ListBuddy 와 ListHead 가 맡는다.
// 온보딩에서 맛 셋을 고르고 들어온 하늘에서는, 그 별들이 모인 자리에서 태어나 골라 둔 바틀이 있다고 말을 건다.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { PressableProps } from 'react-native';
import * as Haptics from 'expo-haptics';
import { C } from '../../theme/tokens';
import { useScreenWidth } from '../../theme/useAtlasInsets';
import { isMember, useBU } from '../../state/store';
import { weekHint } from '../../data/quests';
import type { WeekFind } from '../../data/quests';
import { tr, useLang } from '../../i18n';
import { ChevronIcon } from '../Icons';
import { motionReduced } from '../Motion';
import { T } from '../ui';
import { Bubble } from './Bubble';
import { Buddy, onHead } from './Buddy';
import { linesFor } from './lines';
import type { Entry, Held, Line } from './lines';
import { born, cheer, drop, duck, hiccup, land, leap, rise, speak, useLife, wave } from './motion';
import { hasMet, meet, useSkySpot } from './place';
import { perch } from './seat';
import { FOOT, HOME_MS, SIDE, TOP, glide, nameTop, path, tip, whereIs } from './spots';
import type { Path, Spot } from './spots';
import { Trail } from './Trail';
import { useHold } from './useHold';

const title = () => tr('Bottle guide', '바틀 길잡이');

// 나타나는 길과 걸리는 시간. 처음에는 별똥별처럼 내려온다. 탐색 탭에서 돌아올 때(home)는 ListBuddy 가 이 자리까지 데려다준다
const ARRIVE: Record<Entry, number> = { meet: 980, born: 700, home: HOME_MS, first: 760, back: 360 };
const LAND: Partial<Record<Entry, number>> = { meet: 0.72, born: 0.5, first: 0.72 }; // 그 길의 어디쯤에서 자세를 푸는지
// 앱을 켠 직후에는 앞 화면이 걷히고 시음 기록을 다 읽기를 기다린다 — 별이 있는 하늘을 빈 하늘로 알고 말을 걸지 않게
const WAIT = 640;
const waitOf = (entry: Entry) => (entry === 'meet' ? WAIT : 0);
// edge 는 화면 오른쪽 바깥
function wayIn(entry: Entry, to: Spot, edge: number, empty: boolean): Path {
  if (entry === 'born') return glide({ x: to.x, y: to.y + 10, u: to.u * 0.12 }, to, { stiff: 12.5, calm: 0.5 });
  if (entry === 'home' || entry === 'back') return path({ x: to.x, y: to.y + 8, u: to.u * 0.8 }, to, { start: 0.4, end: 1.35 });
  if (empty) return path({ x: to.x + 70, y: to.y - 230, u: to.u * 0.35 }, to, { start: 0.35, end: 1.16, bow: -34, lean: -18 });
  return path({ x: edge, y: to.y - 46, u: to.u * 0.8 }, to, { start: 0.45, end: 1.22, lean: 14 });
}
// 보이는 정도는 늘 이렇게 이어서 바꾼다. 네이티브 값을 바로 고치면, 조금 늦게 놓이는 화면이 옛 투명도로 덮어쓴다
const fade = (v: Animated.Value, toValue: number, duration: number, delay = 0) => Animated.timing(v, { toValue, duration, delay, useNativeDriver: true });

// 말풍선 — 한마디씩 꺼내 말하고(lines.ts), 말할 때마다 길잡이가 입을 열거나 딸꾹한다. part 는 말을 거는 때, asks 에는 지금 권하고 있는 이번 주의 술을 적어 둔다
function Talk({ on, part, empty, asks, ...bubble }: { on: boolean; part: Entry | Held; empty: boolean; asks: { current?: WeekFind }; x: number; w: number; press: PressableProps }) {
  const { st } = useBU(), lang = useLang(), me = { picks: st.tastes, fresh: st.newcomer, guest: !isMember(st.profile) }, mine = useRef(me);
  mine.current = me;
  const [say, setSay] = useState<string | null>(null);
  useEffect(() => {
    asks.current = undefined;
    if (!on) { setSay(null); return; }
    const still = motionReduced(), held = part === 'held' || part === 'moved';
    let timer: ReturnType<typeof setTimeout> = setTimeout(() => {
      const { first, next } = linesFor(part, () => ({ empty, ...mine.current, met: hasMet(), hour: new Date().getHours(), week: weekHint() }), still);
      const tell = (queue: Line[]) => {
        const [line = next?.(), ...rest] = queue;
        setSay(line?.text ?? null); asks.current = line?.week;
        if (line?.act === 'hic') hiccup(); else if (line?.text && line.act !== 'yelp') speak();
        if (line?.act === 'hop') cheer();
        if (line?.ms) timer = setTimeout(() => tell(rest), line.ms);
      };
      tell(first);
      if (!held) meet(true);
    }, held ? 0 : waitOf(part) + (still ? 0 : ARRIVE[part] * 0.8));
    return () => clearTimeout(timer);
  }, [on, part, empty, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Bubble say={say} small={!empty} {...bubble} />;
}

// show = 우주 화면이 맨 앞이고 다른 것이 열려 있지 않다. sky = 별자리를 보고 있다(지구본이면 false). onOpen 은 이번 주의 술을 권하던 중이면 그것을 받는다
export function SkyBuddy({ show, sky, empty, onOpen }: { show: boolean; sky: boolean; empty: boolean; onOpen: (week?: WeekFind) => void }) {
  const { st } = useBU();
  useLang();
  const w = useScreenWidth(), { height: h } = useWindowDimensions();
  const { base, spot, room } = useSkySpot(empty); // 모두 처음 자리(base)에 놓고, 옮긴 만큼 통째로 밀어 둔다
  const at = whereIs(st);

  const [entry, setEntry] = useState<Entry>('meet'); // 다음에(또는 지금) 나타나는 방법
  const met = useRef<null | 'empty' | 'stars'>(null); // 마지막으로 만난 하늘
  const go = useRef(new Animated.Value(0)).current; // 나타나는 길의 어디쯤
  const seen = useRef(new Animated.Value(0)).current, words = useRef(new Animated.Value(0)).current; // 전체가, 그중 말풍선과 이름이 보이는 정도
  const from = useRef(spot), asks = useRef<WeekFind | undefined>(undefined);
  if (!show) from.current = spot; // 나타난 뒤에 옮긴 것은 다음에 나타날 때부터
  const edge = w + 64 - (from.current.x - base.x);
  const way = useMemo(() => wayIn(entry, base, edge, empty), [entry, base, edge, empty]), ride = useMemo(() => onHead(base.u), [base.u]);

  // 숨어 있는 동안 다음에 나타날 방법을 정해 둔다. 빈 하늘에서 만난 뒤 첫 별이 생겼으면 함께 기뻐한다
  const gathering = st.welcome === 'gather' && st.tab === 'universe';
  useLayoutEffect(() => {
    if (show) return;
    if (gathering) setEntry('born');
    else if (met.current) setEntry(met.current === 'empty' && !empty ? 'first' : at === 'sky' ? 'back' : 'home');
  }, [show, at, empty, gathering]);
  useLayoutEffect(() => {
    if (!show) { Animated.parallel([fade(seen, 0, 170), fade(words, 0, 170)]).start(); return; } // 다 나타나 있었는지(perch)는 남겨 둔다 — 탐색 탭으로 뛰어가도 되는지 ListBuddy 가 본다
    perch.here = false;
    const wait = waitOf(entry), ms = ARRIVE[entry], still = motionReduced(), moves = !still && entry !== 'home', lands = moves && LAND[entry];
    go.setValue(moves ? 0 : 1);
    const run = Animated.parallel([
      fade(seen, 1, entry === 'home' ? 1 : entry === 'born' ? 70 : 200, wait), fade(words, 1, 200, still ? wait : wait + ms * 0.62),
      ...(moves ? [Animated.timing(go, { toValue: 1, duration: ms, delay: wait, easing: Easing.linear, useNativeDriver: true })] : []),
    ]);
    run.start();
    const timers = [setTimeout(() => { met.current = empty ? 'empty' : 'stars'; if (entry === 'born') born(); else if (lands) drop(); }, wait), setTimeout(() => { perch.here = true; }, wait + ms)];
    if (lands) timers.push(setTimeout(land, wait + ms * lands), setTimeout(wave, wait + ms + 160));
    return () => { run.stop(); timers.forEach(clearTimeout); };
  }, [show, empty]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (st.welcome === 'sea') meet(false); }, [st.welcome]); // 새 계정으로 시작한다
  useLife(show);
  const open = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    perch.here = true; // 나타나는 중에 눌러도 그 자리에서 뛰어간다
    leap();
    fade(words, 0, 130).start(); // 탐색 탭을 만드는 동안 말이 남아 있지 않게 먼저 거둔다
    onOpen(asks.current);
  };
  const hold = useHold({ base, spot, room, empty, show, ready: () => perch.here && at === 'sky', onPress: open }), { held, off } = hold;
  // 이름은 손에 들린 동안 거둔다
  const name = useRef(new Animated.Value(1)).current;
  useEffect(() => { fade(name, held === 'held' ? 0 : 1, 160, held === 'held' ? 0 : 120).start(); }, [held, name]);
  const press = { accessible: false, disabled: !show, onPress: open, onPressIn: duck, onPressOut: rise }; // 말풍선과 이름도 누를 수 있다. 읽어 주는 버튼은 길잡이 하나로 둔다
  const mute = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', pointerEvents: 'box-none' } as const;
  const arm = SIDE * base.u + 10;
  return (
    <View collapsable={false} pointerEvents={show ? 'box-none' : 'none'} style={[StyleSheet.absoluteFill, { opacity: sky ? 1 : 0 }]}>
      <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { opacity: seen }]}>
        <Trail />
        <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { transform: [{ translateX: off.x }, { translateY: off.y }] }]}>
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: at === 'sky' ? 1 : 0 }]}><Buddy path={way} go={go} /></View>
          <Animated.View {...mute} style={[StyleSheet.absoluteFill, { opacity: words }]}>
            <Animated.View pointerEvents="box-none" style={{ position: 'absolute', left: base.x - spot.x, width: w, bottom: h - tip(base), transform: ride }}>
              <Talk on={show} part={held ?? entry} empty={empty} asks={asks} x={spot.x} w={w} press={press} />
            </Animated.View>
            {empty && (
              <Animated.View pointerEvents="box-none" style={{ position: 'absolute', left: base.x - 90, width: 180, top: nameTop(base), alignItems: 'center', opacity: name }}>
                <Pressable {...press} hitSlop={6}><NamePill /></Pressable>
              </Animated.View>
            )}
          </Animated.View>
          {show && (
            <View {...hold.pan} style={{ position: 'absolute', left: base.x - arm, width: arm * 2, top: base.y - TOP * base.u - 8, height: (TOP + FOOT) * base.u + 16 }}>
              <Pressable accessibilityRole="button" accessibilityLabel={title()} accessibilityHint={tr('Opens Discover with bottles for you', '탐색 탭에서 추천 바틀을 보여 줘요')}
                {...hold.press} pressRetentionOffset={FAR} style={StyleSheet.absoluteFill} />
            </View>
          )}
        </Animated.View>
      </Animated.View>
    </View>
  );
}
// 옮긴 만큼은 네이티브에서만 밀려 있어, 누른 채 조금 움직이면 버튼을 벗어난 줄 안다. 그래서 넉넉히 둔다
const FAR = { top: 2000, bottom: 2000, left: 2000, right: 2000 };

function NamePill() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, height: 34, paddingLeft: 15, paddingRight: 11, borderRadius: 17, backgroundColor: 'rgba(66,68,84,0.62)' }}>
      <T sb style={{ fontSize: 14.5 }}>{title()}</T>
      <ChevronIcon size={13} color={C.muted} />
    </View>
  );
}
