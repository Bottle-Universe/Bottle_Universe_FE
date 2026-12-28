// 탐색 탭의 머리에 앉은 길잡이 — 뛰어오고 돌아가는 동안에는 ListBuddy 가 화면 맨 위에서, 앉아 있는 동안에는 ListHead 가 목록 안에서 그린다.
// 그래야 목록을 넘길 때 함께 올라간다. 둘이 같은 답(useFlying)을 보고 한 번에 바뀌어, 비거나 겹치는 순간이 없다.
import { useSyncExternalStore } from 'react';
import { Animated } from 'react-native';
import { useBU } from '../../state/store';
import { FOOT, whereIs } from './spots';
import type { Spot } from './spots';

let seated = false;
const subs = new Set<() => void>();
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function sit(yes: boolean): void {
  if (seated === yes) return;
  seated = yes;
  subs.forEach((f) => f());
}
export const isSeated = () => seated;

export function useFlying(): boolean {
  const { st } = useBU(), sat = useSyncExternalStore(subscribe, isSeated, () => false), at = whereIs(st);
  return at === 'home' || (at === 'list' && !sat);
}

// 하늘의 길잡이가 제자리에 다 나타나 있는지. 아직이면 탐색 탭을 눌러도 뛰어가지 않고, 앉은 채로 맞는다
export const perch = { here: false };

// 목록이 위로 올라간 만큼. 앉은 자리가 화면 밖으로 나갔으면, 돌아갈 때 화면 바로 위에서 내려온다
export const rolled = new Animated.Value(0);
export const roll = (y: number, seat: Spot) => rolled.setValue(-Math.min(Math.max(y, 0), seat.y + (FOOT + 0.1) * seat.u));
