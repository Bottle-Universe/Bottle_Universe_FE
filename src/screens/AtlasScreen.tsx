// 기록 탭 — 첫 화면(LogHome)에 시음 달력과 최근 마신 술, 숫자로 본 기록을 놓고, '전체 보기'나 검색을 누르면 마신 술의 전체 목록이 자리를 이어받는다.
// 탐색 탭에서 '좋아요 고르기'로 열면(st.liking) 마신 술의 좋아요를 여러 개 고른다. 마실 술을 고르는 곳은 탐색 탭, 좋아요·관심·리뷰를 모아 보는 곳은 프로필 탭이다.
import React from 'react';
import { LogHome } from '../components/log/LogHome';
import { ShelfStage } from '../components/log/ShelfStage';
import { BU } from '../data/bottles';
import { useBU } from '../state/store';

export default function AtlasScreen() {
  const { st: { liking, shelf } } = useBU();
  return <ShelfStage tab="atlas" open={liking || (shelf === 'book' && BU.tastedList().length) ? 'book' : null} picking={liking} Home={LogHome} />;
}
