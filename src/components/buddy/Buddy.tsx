// 길잡이 그림 — 기분 좋게 취한 말랑한 별. 몸(좌우), 얼굴, 기포를 겹쳐 그리고 motion.ts 의 값에 따라 따로 움직인다. 홍조는 몸 그림에 들어 있다.
// 크기 BASE 로 한 번만 그리고, 놓이는 자리(spots.ts)에 맞춰 통째로 옮기고 줄인다.
import React, { useMemo } from 'react';
import { Animated, Image, View } from 'react-native';
import { Image as Sheet } from 'expo-image';
import Svg, { Ellipse, Path as Line } from 'react-native-svg';
import { Glow } from '../welcome/light';
import { ART } from './art';
import { COLS, FIZZ_MS, FRAMES, pose } from './motion';
import { FOOT, TOP } from './spots';
import type { Path } from './spots';

const BASE = 72; // 1u 를 몇 pt 로 그릴지
const px = (u: number) => u * BASE;
// 몸 한가운데가 원점인 자리(x 오른쪽, y 위)를 그림 상자의 자리로
const OX = px(1.06), OY = px(1.08), WIDTH = OX * 2, HEIGHT = OY + px(1.02);
const at = (x: number, y: number, w: number, h: number) => ({ position: 'absolute', left: OX + px(x - w / 2), top: OY - px(y + h / 2), width: px(w), height: px(h) }) as const;
// −1 · 0 · 1 일 때의 값
const span = (v: Animated.Value, a: number, zero: number, b: number) => v.interpolate({ inputRange: [-1, 0, 1], outputRange: [a, zero, b] });
const rise = (v: Animated.Value, by: number, from = 0) => v.interpolate({ inputRange: [0, 1], outputRange: [from, from + by] });
// 되풀이하는 0→1 을 물결로. 네이티브 드라이버의 보간은 곡선을 받지 못해 여러 점으로 나눠 넘긴다
const STEPS = Array.from({ length: 33 }, (_, i) => i / 32);
const sin = (k: number) => Math.sin(2 * Math.PI * k);
const wave = (v: Animated.Value, f: (k: number) => number) => v.interpolate({ inputRange: STEPS, outputRange: STEPS.map(f) });

// 몸의 한쪽 — 팔을 든 정도에 맞는 그림 한 칸만 보인다
const HALF_W = 245 / 200, HALF_H = 410 / 200, INK = '#2a1712', MAW = '#3b1512';
const TRIM = 2; // 옆 칸의 가장자리가 실금처럼 비치지 않게, 비어 있는 바깥쪽을 조금 잘라 낸다(pt)
const cell = (v: Animated.Value, out: (f: number) => number) => {
  const frames = Array.from({ length: FRAMES }, (_, f) => f);
  return v.interpolate({ inputRange: frames.flatMap((f) => [f - 0.5, f + 0.49999]), outputRange: frames.flatMap((f) => [out(f), out(f)]), extrapolate: 'clamp' });
};
const Half = React.memo(function Half({ side, frame }: { side: -1 | 1; frame: Animated.Value }) {
  const w = px(HALF_W), h = px(HALF_H), box = at(side * 0.4325, 0.025, HALF_W, HALF_H), cut = side < 0 ? TRIM : 0;
  const move = useMemo(() => [{ translateX: cell(frame, (f) => -(f % COLS) * w - cut) }, { translateY: cell(frame, (f) => -Math.floor(f / COLS) * h) }], [frame, w, h, cut]);
  return (
    <View style={{ ...box, left: box.left + cut, width: w - TRIM, overflow: 'hidden' }}>
      <Animated.View style={{ transform: move }}>
        {/* 큰 그림이라 RN 의 Image 로 놓으면 나타날 때마다 화면을 멈추고 새로 푼다. 한 번 풀어 둔 것을 다시 쓴다 */}
        <Sheet source={side < 0 ? ART.left : ART.right} cachePolicy="memory" allowDownscaling={false} style={{ width: w * COLS, height: (h * FRAMES) / COLS }} />
      </Animated.View>
    </View>
  );
});

// 얼굴 — 고개를 돌리면 눈과 입이 조금씩 다르게 옮겨 가 둥근 얼굴처럼 보이고, 몸이 흔들릴 때는 한 박자 늦게 따라간다
const EYE_X = 0.19, EYE_Y = 0.045, EYE_H = 0.177, EYE_W = (EYE_H * 44) / 54, LOOK = 5.6;
const look = (depth: number) => [{ translateX: span(pose.lookX, -LOOK * depth, 0, LOOK * depth) }, { translateY: span(pose.lookY, LOOK * 0.72 * depth, 0, -LOOK * 0.72 * depth) }];
const LAG = [{ translateX: wave(pose.sway, (k) => 1.4 * sin(2 * k - 0.08)) }, { translateY: wave(pose.sway, (k) => 0.9 * sin(k)) }];
// 눈 셋(뜬 눈, 지그시 감은 눈, 웃는 눈)과 입 셋(미소, 벌린 입, 오므린 입)은 하나씩만 보인다
const ramp = (v: Animated.Value, from: number, till: number, a: number, b: number) => v.interpolate({ inputRange: [from, till], outputRange: [a, b], extrapolate: 'clamp' });
const calm = ramp(pose.joy, 0, 0.5, 1, 0), merry = ramp(pose.joy, 0, 0.4, 0, 1);
const awake = Animated.multiply(calm, ramp(pose.lid, 0.12, 0.2, 0, 1)), dozing = Animated.multiply(calm, ramp(pose.lid, 0.12, 0.2, 1, 0));
const quiet = ramp(pose.gasp, 0, 1, 1, 0), wide = rise(pose.gasp, 0.08, 1);
const smile = Animated.multiply(quiet, ramp(pose.mouth, 0.12, 0.2, 1, 0)), talk = Animated.multiply(quiet, ramp(pose.mouth, 0.12, 0.2, 0, 1));
const n = (u: number) => px(u).toFixed(2);
const Drawn = ({ w, h, children }: { w: number; h: number; children: React.ReactNode }) => <Svg width={px(w)} height={px(h)} viewBox={`${-px(w / 2)} ${-px(h / 2)} ${px(w)} ${px(h)}`}>{children}</Svg>;
const Stroke = ({ d, width }: { d: string; width: number }) => <Line d={d} stroke={INK} strokeWidth={px(width)} strokeLinecap="round" fill="none" />;
const over = { position: 'absolute' } as const;
const Face = React.memo(function Face() {
  return (
    <Animated.View style={{ width: WIDTH, height: HEIGHT, transform: LAG }}>
      {[-1, 1].map((s) => (
        <Animated.View key={s} style={{ ...at(s * EYE_X, EYE_Y, 0.24, EYE_H), alignItems: 'center', transform: look(1) }}>
          <Animated.View style={{ opacity: awake, transform: [{ scaleY: pose.lid }, { scale: wide }] }}><Image source={ART.eye} fadeDuration={0} style={{ width: px(EYE_W), height: px(EYE_H) }} /></Animated.View>
          <Animated.View style={{ ...over, opacity: dozing }}><Drawn w={0.24} h={EYE_H}><Stroke d={`M ${n(-0.07)} ${n(-0.01)} Q 0 ${n(0.076)} ${n(0.07)} ${n(-0.01)}`} width={0.034} /></Drawn></Animated.View>
          <Animated.View style={{ ...over, opacity: merry }}><Drawn w={0.24} h={EYE_H}><Stroke d={`M ${n(-0.076)} ${n(0.032)} Q 0 ${n(-0.086)} ${n(0.076)} ${n(0.032)}`} width={0.037} /></Drawn></Animated.View>
        </Animated.View>
      ))}
      <Animated.View style={{ ...at(0, EYE_Y - 0.13, 0.2, 0.16), transform: look(1.08) }}>
        <Animated.View style={{ ...over, opacity: smile }}><Drawn w={0.2} h={0.16}><Stroke d={`M ${n(-0.053)} ${n(-0.036)} Q 0 ${n(0.042)} ${n(0.053)} ${n(-0.036)}`} width={0.023} /></Drawn></Animated.View>
        <Animated.View style={{ ...over, opacity: talk, transformOrigin: '50% 22.5%', transform: [{ scaleY: pose.mouth }] }}>
          <Drawn w={0.2} h={0.16}>
            <Line d={`M ${n(-0.066)} ${n(-0.044)} Q 0 ${n(-0.002)} ${n(0.066)} ${n(-0.044)} Q ${n(0.053)} ${n(0.067)} 0 ${n(0.067)} Q ${n(-0.053)} ${n(0.067)} ${n(-0.066)} ${n(-0.044)} Z`} fill={MAW} stroke={MAW} strokeWidth={1} strokeLinejoin="round" />
            <Ellipse cx={0} cy={px(0.0435)} rx={px(0.033)} ry={px(0.0215)} fill="#ff8d7c" />
          </Drawn>
        </Animated.View>
        <Animated.View style={{ ...over, opacity: pose.gasp }}><Drawn w={0.2} h={0.16}><Ellipse cx={0} cy={px(-0.008)} rx={px(0.034)} ry={px(0.042)} fill={MAW} /></Drawn></Animated.View>
      </Animated.View>
    </Animated.View>
  );
});

// 머리 양옆에서 솟는 기포 — 말풍선을 비켜 올라가며 흩어진다. [옆으로 벌어지는 폭, 반지름, 늦게 나오는 만큼(ms), 흔들리는 쪽]
const POPS = [[62, 5.2, 0, 1], [82, 3.6, 100, -1], [66, 2.8, 240, 1], [-66, 4.2, 140, -1], [-80, 2.6, 300, 1]].map(([x, r, late, side]) => {
  const ks = STEPS.filter((_, i) => i % 2 === 0), inputRange = ks.map((k) => (late + k * 1250) / FIZZ_MS);
  const go = (f: (k: number) => number) => pose.fizz.interpolate({ inputRange, outputRange: ks.map(f), extrapolate: 'clamp' });
  return { r, style: { opacity: go((k) => Math.min(1, k * 9, (1 - k) / 0.28)), transform: [
    { translateX: go((k) => x * Math.min(1, 0.55 + 1.8 * k) + side * 5 * Math.sin(7 * k)) }, { translateY: go((k) => -52 - 92 * (1 - (1 - k) ** 3)) }, { scale: go((k) => Math.min(1, 0.55 + 2.25 * k)) },
  ] } };
});
const Fizz = React.memo(function Fizz() {
  return POPS.map(({ r, style }, i) => (
    <Animated.View key={i} style={{ position: 'absolute', left: OX - r, top: OY - r, width: r * 2, height: r * 2, borderRadius: r, borderWidth: 0.9, borderColor: 'rgba(255,226,172,0.9)', backgroundColor: 'rgba(255,206,120,0.24)', ...style }}>
      <View style={{ position: 'absolute', left: r * 0.4 - 0.9, top: r * 0.43 - 0.9, width: r * 0.48, height: r * 0.34, borderRadius: r * 0.17, backgroundColor: '#fff', transform: [{ rotate: '-35deg' }] }} />
    </Animated.View>
  ));
});

// 떠서 살랑거리는 몸짓과 튀어 오르기, 숨쉬기와 눌림. 발끝을 붙박아 두고 움직인다
const HOP = 12, STRETCH = 1.13;
const FLOAT = [{ translateY: wave(pose.float, (k) => 4.2 * sin(k)) }, { translateY: rise(pose.hop, -HOP) }, { rotate: pose.tilt.interpolate({ inputRange: [-1, 1], outputRange: ['-9deg', '9deg'] }) }, { rotate: pose.sway.interpolate({ inputRange: STEPS, outputRange: STEPS.map((k) => `${3.9 * sin(2 * k) + 1.1 * sin(k)}deg`) }) }];
const BODY = [{ scaleX: wave(pose.breath, (k) => 1 - 0.007 * sin(k)) }, { scaleY: wave(pose.breath, (k) => 1 + 0.012 * sin(k)) }, { scaleX: span(pose.squash, 0.9, 1, 1.13) }, { scaleY: span(pose.squash, STRETCH, 1, 0.84) }];
// 잡혔을 때 — 얼굴이 손가락 위로 보이게 들리고 커진다. 작을수록 더 커진다. u 는 길잡이의 크기
const lifted = (u: number) => ({ up: 30, grow: 0.06 + 0.26 * Math.min(1, Math.max(0, (72 - u) / 38)) });
const turned = (v: Animated.Value, by: 1 | -1) => v.interpolate({ inputRange: [-360, 360], outputRange: [`${-360 * by}deg`, `${360 * by}deg`] });
// 끌려가며 뒤로 처지고, 움직이는 쪽으로 늘어난다
const DRAGGED = [{ rotate: turned(pose.lean, 1) }, { rotate: turned(pose.aim, 1) }, { scaleX: rise(pose.pull, 1, 1) }, { scaleY: rise(pose.pull, -0.8, 1) }, { rotate: turned(pose.aim, -1) }];
// 머리 위에 얹힌 것(말풍선)이 튀어 오르거나 들린 머리에 밀려 함께 올라가는 만큼
export const onHead = (u: number) => {
  const { up, grow } = lifted(u);
  return [{ translateY: rise(pose.hop, (-HOP * u) / BASE) }, { translateY: span(pose.squash, -(STRETCH - 1) * (TOP + FOOT) * u, 0, 0) }, { translateY: rise(pose.lift, -up - grow * TOP * u) }];
};

// 길(path)의 어디쯤 있는지는 go(0→1)가 정한다. 1 이면 제자리
export const Buddy = React.memo(function Buddy({ path: p, go }: { path: Path; go: Animated.Value }) {
  const place = useMemo(() => {
    const along = (outputRange: number[] | string[]) => go.interpolate({ inputRange: p.at, outputRange: outputRange as number[] }), { up, grow } = lifted(p.u[p.u.length - 1]);
    return {
      transform: [{ translateX: along(p.x) }, { translateY: along(p.y) }, { translateY: rise(pose.lift, -up) }, { rotate: along(p.turn.map((d) => `${d}deg`)) as unknown as string },
        { scale: along(p.u.map((u) => u / BASE)) }, { scale: rise(pose.lift, grow, 1) }, ...DRAGGED],
    };
  }, [p, go]);
  const feet = `${OX}px ${OY + px(FOOT)}px`;
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: -OX, top: -OY, width: WIDTH, height: HEIGHT, transformOrigin: `${OX}px ${OY}px`, ...place }}>
      <View style={{ position: 'absolute', left: OX - px(1.9), top: OY - px(1.9) }}><Glow r={px(1.9)} color="#ffc476" opacity={0.36} /></View>
      <Fizz />
      <Animated.View style={{ width: WIDTH, height: HEIGHT, transformOrigin: feet, transform: FLOAT }}>
        <Animated.View style={{ width: WIDTH, height: HEIGHT, transformOrigin: feet, transform: BODY }}>
          <Half side={-1} frame={pose.left} />
          <Half side={1} frame={pose.right} />
          <Face />
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
});
