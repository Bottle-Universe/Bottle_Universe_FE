// 온보딩 화면의 자리 — 하늘(글·별)과 바다(버튼)가 작은 화면에서도 서로 겹치지 않게 한 곳에서 정한다.
import { seaFrame } from '../../theme/seaFrame';
import type { SeaFrame } from '../../theme/seaFrame';

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const NAME_NOTE = 20; // 이름 아래에서 안내 글까지

export interface WelcomeLayout {
  w: number; h: number;
  top: number; // 위쪽 글자 버튼과 우주 탭 제목이 시작하는 높이
  sea: SeaFrame;
  title: number; // 명조 제목 크기
  titleLine: number; // 제목 한 줄 높이
  head: number; // 고르는 화면(첫 잔·맛)의 제목 위치
  // "이 우주의 주인은" — 한가운데(middle)에 크게 떴다가, rest 배로 작아지며 question 으로 올라간다
  asking: number; askingLine: number;
  middle: number;
  question: number;
  rest: number;
  name: number; // 이름이 놓이는 위치
  nameSize: number;
  nameLine: number;
  ask: number; // 첫 질문 위치
  star: { x: number; y: number }; // 첫 별이 생기는 자리
  under: number; // 별 아래 글의 위치
  bottom: number; // 버튼 묶음의 아래 여백
  side: number;
}

export function welcomeLayout(w: number, h: number, headerTop: number, bottom: number): WelcomeLayout {
  const sea = seaFrame(w, h, headerTop, bottom);
  const k = clamp(Math.min(w / 402, h / 800), 0.8, 1);
  const title = Math.round(30 * k), titleLine = Math.round(title * 1.5);
  const asking = Math.round(33 * k), askingLine = Math.round(asking * 1.5), rest = Math.max(18, Math.round(20 * k)) / asking;
  const question = headerTop + 42, asked = question + askingLine * 2 * rest;
  const nameSize = Math.round(44 * k), nameLine = Math.round(nameSize * 1.4);
  // 이름은 질문과, 키보드 위로 올라온 버튼 사이의 한가운데에. 키보드는 화면의 40% 남짓을 가린다
  const free = Math.min(h * 0.6, h - 255) - 16 - 52, name = Math.round(Math.max(asked + 12, (asked + free - nameLine - NAME_NOTE - 20) / 2));
  const star = { x: w / 2, y: Math.max(headerTop + 110, Math.round(h * 0.297)) };
  return {
    w, h, top: headerTop, sea, title, titleLine, asking, askingLine, middle: Math.round(h * 0.43 - askingLine), question, rest, name, nameSize, nameLine, star,
    head: Math.max(headerTop + 46, Math.round(h * 0.128)),
    ask: Math.max(headerTop + 60, Math.round(h * 0.2)),
    under: Math.max(star.y + 38, Math.min(star.y + Math.round(84 * k), sea.horizon - 96)), // 되도록 수평선 위에, 그래도 별을 덮지는 않게
    bottom: bottom + 14,
    side: Math.round(clamp(w * 0.065, 20, 28)),
  };
}
