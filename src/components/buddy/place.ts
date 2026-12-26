// 이 기기에 남기는 길잡이의 기억 — 사용자가 옮겨 둔 자리와, 인사를 나눴는지.
// 자리는 머물 수 있는 범위 안의 비율로 기억해 화면 크기가 달라도 맞는다. 별이 없는 하늘과 별이 생긴 하늘을 따로 둔다.
import { useMemo, useSyncExternalStore } from 'react';
import { useWindowDimensions } from 'react-native';
import BuVideo from '../../../modules/bu-video';
import { BU } from '../../data/bottles';
import { storage } from '../../data/storage';
import { useAtlasInsets, useScreenWidth } from '../../theme/useAtlasInsets';
import { clamp } from '../welcome/layout';
import { cornerSpot, raiseFor, roomFor, skySpot } from './spots';
import type { Area, Point, Spot } from './spots';

type Rate = [number, number];
const KEY = 'bu-guide-place', MET_KEY = 'bu-guide-met';
let kept: { empty?: Rate; stars?: Rate } = {};
const subs = new Set<() => void>();
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const isRate = (v: unknown): v is Rate => Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && n >= 0 && n <= 1);

// 만난 적이 있는지. 새 계정으로 시작하면 다시 처음 만난다
let met = false;
export const hasMet = () => met;
export function meet(yes: boolean): void {
  if (met === yes) return;
  met = yes;
  (yes ? storage.setItem(MET_KEY, '1') : storage.removeItem(MET_KEY)).catch(() => { /* 저장 실패 — 다음에 한 번 더 인사한다 */ });
}

// 저장된 것 불러오기 — 앱 시작 시 한 번
export async function loadPlace(): Promise<void> {
  met = (await storage.getItem(MET_KEY).catch(() => null)) === '1';
  try {
    const { empty, stars } = JSON.parse((await storage.getItem(KEY)) || '{}');
    kept = { ...(isRate(empty) && { empty }), ...(isRate(stars) && { stars }) };
    subs.forEach((f) => f());
  } catch { /* 처음 자리 유지 */ }
}
const rate = (v: number, a: number, b: number) => (b - a > 1 ? clamp((v - a) / (b - a), 0, 1) : 0.5);
export function keepPlace(empty: boolean, at: Point, room: Area): void {
  kept = { ...kept, [empty ? 'empty' : 'stars']: [rate(at.x, room.left, room.right), rate(at.y, room.top, room.bottom)] };
  storage.setItem(KEY, JSON.stringify(kept)).catch(() => { /* 저장 실패 — 이번 실행 동안만 유지 */ });
  subs.forEach((f) => f());
}

// 하늘의 길잡이 — base 처음 자리, spot 지금 자리(옮기지 않았으면 처음 자리), room 옮길 수 있는 범위
export function useSkySpot(empty: boolean): { base: Spot; spot: Spot; room: Area } {
  const insets = useAtlasInsets(), w = useScreenWidth(), { height: h } = useWindowDimensions(), { headerTop, bottom } = insets;
  const moved = useSyncExternalStore(subscribe, () => kept[empty ? 'empty' : 'stars'], () => undefined), raise = raiseFor(BU.tastedList().length, !!BuVideo);
  return useMemo(() => {
    const base = empty ? skySpot(w, h, headerTop, bottom) : cornerSpot(w, h, bottom, raise), room = roomFor(base, w, h, headerTop, bottom, empty);
    const spot = moved ? { x: room.left + (room.right - room.left) * moved[0], y: room.top + (room.bottom - room.top) * moved[1], u: base.u } : base;
    return { base, spot, room };
  }, [empty, w, h, headerTop, bottom, raise, moved]);
}
