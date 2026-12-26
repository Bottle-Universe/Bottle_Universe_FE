// 추천 리스트의 머리에 앉은 길잡이 — 뛰어오고 돌아가는 동안에는 ListBuddy 가 화면 맨 위에서, 앉아 있는 동안에는 ListHead 가 목록 안에서 그린다.
// 그래야 목록을 넘길 때 함께 올라가 위쪽 막대 밑으로 지나간다. 둘이 같은 답(useFlying)을 보고 한 번에 바뀌어, 비거나 겹치는 순간이 없다.
import { useSyncExternalStore } from 'react';
import { Animated } from 'react-native';
import { useBU } from '../../state/store';
import { cheer } from './motion';
import { FOOT, SEAT, whereIs } from './spots';

let seated = false, later: ReturnType<typeof setTimeout> | undefined;
const subs = new Set<() => void>();
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function sit(yes: boolean): void {
  clearTimeout(later);
  if (seated === yes) return;
  seated = yes;
  subs.forEach((f) => f());
}
export const isSeated = () => seated;

export function useFlying(): boolean {
  const { st } = useBU(), sat = useSyncExternalStore(subscribe, isSeated, () => false), at = whereIs(st);
  return at === 'home' || (at === 'list' && !sat);
}

// 보고 있는 목록이 위로 올라간 만큼. 앉은 자리가 화면 밖으로 나갔으면, 돌아갈 때 화면 바로 위에서 내려온다
export const rolled = new Animated.Value(0);
export const roll = (y: number) => rolled.setValue(-Math.min(y, SEAT.y + (FOOT + 0.1) * SEAT.u));

// 두 목록이 바뀌는 동안(SWAP_MS) 길잡이는 목록에서 나와 제자리에서 폴짝 뛴다 — 목록만 바뀌고 길잡이는 그대로 있게
export const SWAP_MS = 340;
export function swap(): void {
  sit(false);
  cheer();
  later = setTimeout(() => sit(true), SWAP_MS);
}
