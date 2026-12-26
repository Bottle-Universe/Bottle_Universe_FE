// 길잡이를 잡아 옮긴다 — 조금 끌거나 지그시 누르면 손에 매달려 따라오고, 놓으면 미끄러지다 그 자리에 내려앉는다. 짧게 누르면 그대로 누르기다.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, PanResponder } from 'react-native';
import type { GestureResponderEvent, NativeTouchEvent } from 'react-native';
import * as Haptics from 'expo-haptics';
import { motionReduced } from '../Motion';
import type { Held } from './lines';
import { SETTLE_MS, carry, caught, duck, rise, settle } from './motion';
import { keepPlace } from './place';
import { ahead, nearlyStill, outside, settled, speed, step, still, toss } from './ride';
import type { Body } from './ride';
import { FOOT, nearest } from './spots';
import type { Area, Point, Spot } from './spots';
import { sprinkle } from './Trail';

const SLOP = 8, PRESS_MS = 320; // 이만큼 끌거나 이만큼 누르고 있으면 잡는다
const tap = (style: Haptics.ImpactFeedbackStyle) => { Haptics.impactAsync(style).catch(() => {}); };
// 잡은 뒤 다 멎을 때까지. hand 는 몸이 있어야 할 자리(놓으면 null), goal 은 멈출 자리(내려앉을 때 정해진다)
interface Run { b: Body; hand: Point | null; goal: Point | null; slack: boolean; t: number; last: number; path: number; frame: number }

// ready 는 잡을 수 있는지, onPress 는 짧게 눌렀을 때 할 일
export function useHold({ base, spot, room, empty, show, ready, onPress }: { base: Spot; spot: Spot; room: Area; empty: boolean; show: boolean; ready: () => boolean; onPress: () => void }) {
  const [held, setHeld] = useState<Held | null>(null);
  const off = useRef({ x: new Animated.Value(spot.x - base.x), y: new Animated.Value(spot.y - base.y) }).current; // 처음 자리에서 옮겨진 만큼
  const live = useRef({ base, spot, room, empty, show, ready });
  live.current = { base, spot, room, empty, show, ready };
  const run = useRef<Run | null>(null), dragging = useRef(false), caughtBack = useRef(false);
  const put = (p: Point) => { off.x.setValue(p.x - live.current.base.x); off.y.setValue(p.y - live.current.base.y); };
  // 화면 크기가 바뀌거나 다른 하늘이 되면 그 자리로
  useLayoutEffect(() => { if (!run.current) put(spot); }, [spot, base]); // eslint-disable-line react-hooks/exhaustive-deps

  const land = (r: Run) => {
    const { base, room, empty } = live.current;
    const at = r.goal = ahead(r.b, room);
    settle(); keepPlace(empty, at, room); if (live.current.show) setHeld('moved');
    setTimeout(() => { if (run.current?.hand) return; tap(Haptics.ImpactFeedbackStyle.Light); for (let i = 0; i < 5; i++) sprinkle(at.x, at.y + FOOT * base.u, base.u * 0.55, 620); }, SETTLE_MS);
  };
  const frame = (now: number) => {
    const r = run.current;
    if (!r) return;
    const { room, spot } = live.current, dt = r.last ? Math.min(0.05, Math.max(0.001, (now - r.last) / 1000)) : 1 / 60, from = { x: r.b.x, y: r.b.y };
    r.last = now; r.t += dt;
    const bump = step(r.b, dt, room, r), fast = speed(r.b);
    if (bump > 260) { tap(Haptics.ImpactFeedbackStyle.Light); for (let i = 0; i < 4; i++) sprinkle(r.b.x, r.b.y, spot.u * 0.8); }
    r.path += Math.hypot(r.b.x - from.x, r.b.y - from.y);
    if (r.path > 24 && fast > 130) { r.path = 0; sprinkle(r.b.x - (r.b.vx / fast) * spot.u * 0.45, r.b.y - (r.b.vy / fast) * spot.u * 0.45, spot.u * 0.42); }
    put(r.b); carry(r.b, r.t, dt);
    if (!r.hand && !r.goal && nearlyStill(r.b, room)) land(r);
    if (r.goal && settled(r.b, r.goal)) { put(r.goal); carry(still(r.goal), r.t, dt); run.current = null; return; }
    r.frame = requestAnimationFrame(frame);
  };
  const grab = () => {
    const { spot } = live.current, r = run.current, b = r?.b ?? still(spot); // 미끄러지는 중이었으면 그 자리에서
    if (r) cancelAnimationFrame(r.frame);
    run.current = { b, hand: { x: b.x, y: b.y }, goal: null, slack: false, t: 0, last: 0, path: 0, frame: 0 };
    setHeld('held'); tap(Haptics.ImpactFeedbackStyle.Medium);
    if (motionReduced()) return; // 손만 따라간다
    caught();
    for (let i = 0; i < 7; i++) sprinkle(b.x, b.y, spot.u * 0.85);
    run.current.frame = requestAnimationFrame(frame);
  };
  const letGo = () => {
    const r = run.current;
    if (!r?.hand) return;
    if (motionReduced()) { run.current = null; keepPlace(live.current.empty, nearest(r.hand, live.current.room), live.current.room); setHeld('moved'); return; }
    r.hand = null; toss(r.b); r.slack = outside(r.b, live.current.room) > 0;
  };
  useLayoutEffect(() => { if (!show) { letGo(); setHeld(null); } }, [show]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (run.current) cancelAnimationFrame(run.current.frame); run.current = null; }, []);

  // 따라가는 손가락 하나와, 그것을 따르기 시작할 때의 자리. 그 손가락을 떼고 다른 손가락이 남으면 그 자리에서 이어받는다
  const finger = useRef({ id: '' as unknown, x: 0, y: 0, hand: { x: 0, y: 0 } }).current;
  const follow = (t: NativeTouchEvent, hand: Point) => { Object.assign(finger, { id: t.identifier, x: t.pageX, y: t.pageY, hand: { ...hand } }); };
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_e, g) => (dragging.current = !!run.current?.hand || (Math.hypot(g.dx, g.dy) > SLOP && live.current.ready())),
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: ({ nativeEvent: e }) => {
      if (!run.current?.hand) grab();
      follow(e, run.current!.hand!);
    },
    onPanResponderMove: ({ nativeEvent: e }: GestureResponderEvent) => {
      const r = run.current;
      if (!r?.hand) return;
      let at = e.touches.find((t) => t.identifier === finger.id);
      if (!at) follow(at = e.touches[0] ?? e, r.hand);
      r.hand = { x: finger.hand.x + at.pageX - finger.x, y: finger.hand.y + at.pageY - finger.y };
      if (motionReduced()) put(nearest(r.hand, live.current.room));
    },
    onPanResponderRelease: () => letGo(), onPanResponderTerminate: () => letGo(),
  })).current;
  const press = {
    delayLongPress: PRESS_MS,
    // 던져져 미끄러지는 중에 누르면 붙잡는다
    onPressIn: () => { dragging.current = false; caughtBack.current = !!run.current && !run.current.goal; if (caughtBack.current) grab(); else duck(); },
    onLongPress: () => { if (!run.current?.hand && live.current.ready()) grab(); },
    onPress: () => { if (!caughtBack.current) onPress(); },
    onPressOut: () => { rise(); if (!dragging.current) letGo(); }, // 끌기로 넘어간 것이면 아직 잡고 있다
  };
  return { off, held, pan: pan.panHandlers, press };
}
