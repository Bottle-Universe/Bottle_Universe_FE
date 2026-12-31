// 영상의 색 — 해가 진 뒤의 하늘: 남색 · 연보라 · 장미 · 복숭아. 장면마다 앞세우는 색만 달라진다.
// 바탕은 흑백의 농담으로 그린 다음 이 색들로 칠한다. 농담이 옅은 곳은 숯색, 짙어질수록 뒤의 색이 된다.
import { mix } from './time';

export type RGB = [number, number, number];
export const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as RGB;
export const blend = (a: string, b: string, k: number) => '#' + [1, 3, 5].map((i) => Math.round(mix(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), k)).toString(16).padStart(2, '0')).join('');

export interface Look { ink: string; colors: string[]; stops: number[] } // ink: 글자색 · stops: 그 색이 되는 농담
const look = (ink: string, colors: string[], stops = [0.02, 0.22, 0.38, 0.55, 0.7, 0.84, 1]): Look => ({ ink, colors, stops });
const night = look('#c3d0ee', ['#1a1b1f', '#41608f', '#8a6f9e', '#d06f80', '#f29c82', '#f9cfa8', '#fff0dc']);
const dusk = ['#1b1a1d', '#5c5384', '#b9607e', '#ef8274', '#f9c69c', '#e9c3c4', '#8f86b8'], WIDE = [0.02, 0.2, 0.36, 0.54, 0.72, 0.92, 1.12]; // 속이 연보라로 식는 노을빛. 넓게 밝은 곳이 한 색으로 뭉개지지 않게 끝을 늘린다
export const LOOKS = {
  intro: look(night.ink, dusk, WIDE), days: night, card: night, outro: look(night.ink, dusk, WIDE),
  sky: look('#ffe0c6', ['#17181c', '#37517f', '#8288c0', '#c9708e', '#f08f7c', '#fac398', '#fff1de']),
  count: look('#f9c7a6', ['#1c1a1c', '#6d4c74', '#c05c78', '#ee7f72', '#f6b78f', '#ffe6cb', '#fff4e6']),
  heroes: look('#f8c0ba', dusk, WIDE),
  homes: look('#bfd4f1', ['#191b1f', '#3a6296', '#7389bd', '#c98ba4', '#f4a389', '#fbd4ab', '#fff2dc']),
  taste: look('#f8b8b6', ['#1c1a1c', '#74496f', '#c85d74', '#f0826f', '#f8b98c', '#ffe4c4', '#fff5e8']),
};
export const WHITE = '#ffffff', RING = '#fbdcc0'; // RING: 둥근 사진을 두르는 가는 테

// 술 사진의 바탕 — 가운데가 밝고 가장자리가 깊다. 이웃한 사진끼리 색이 다르도록 이 차례로 돌려 쓴다
const ground = (middle: string, deep: string) => [blend(middle, WHITE, 0.86), blend(middle, WHITE, 0.5), middle, deep];
export const GROUNDS = [['#f3b088', '#c25a6a'], ['#9d8fc0', '#4a5486'], ['#ee8f7c', '#8f4a72'], ['#7f9ccc', '#38558a'], ['#f7c79e', '#d0707a'], ['#d97a8c', '#6d4a78']].map(([a, b]) => ground(a, b));

const BASE = '#1c2338', TAB = ['#355070', '#8a6f9e', '#e07a7f', '#f3bd94'];
export const CARD = {
  base: [blend(BASE, WHITE, 0.09), BASE, blend(BASE, '#000000', 0.28)], // 왼쪽 위에서 오른쪽 아래로
  tab: TAB, tabInk: blend(BASE, '#000000', 0.15), // 오른쪽 띠, 위에서 아래로 · 그 위의 글자
  sky: ['#fbd3ae', '#c0748f', '#3a5684'], dim: '#b7c4e4', // 별자리 뒤의 노을 · 작은 글자
  rear: BASE, rim: rgb(TAB[0]).map((x) => 0.25 + 0.55 * x) as RGB, // 뒷면의 동그라미 · 카드의 옆면
};
