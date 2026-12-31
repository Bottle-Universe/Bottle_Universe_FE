// 프로필 탭 — 첫 화면(ProfileHome)에 내 취향을 놓고, 좋아요·관심·리뷰·배지를 누르면 그 전체 목록이 자리를 이어받는다.
import React from 'react';
import { ShelfStage } from '../components/log/ShelfStage';
import { ProfileHome } from '../components/me/ProfileHome';
import { BU } from '../data/bottles';
import { isSignedIn } from '../state/authNav';
import { useBU } from '../state/store';

export default function AccountScreen() {
  const { st: { shelf, profile } } = useBU();
  // 좋아요와 배지는 이 기기의 기록에서 나오고, 관심과 리뷰는 계정에 있어 로그인해야 볼 수 있다
  const mine = isSignedIn(profile) || ((shelf === 'likes' || shelf === 'badges') && BU.tastedList().length > 0);
  return <ShelfStage tab="acct" open={mine ? shelf : null} Home={ProfileHome} />;
}
