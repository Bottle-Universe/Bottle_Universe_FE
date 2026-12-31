// 프로필 탭 — 첫 화면(ProfileHome)에 이름과 내 취향, 목록을 놓고, 누르면 내 취향이나 좋아요·관심·리뷰·배지의 전체 목록이 자리를 이어받는다.
import React from 'react';
import { ShelfStage } from '../components/log/ShelfStage';
import { ProfileHome } from '../components/me/ProfileHome';
import { BU } from '../data/bottles';
import { flavorOf } from '../data/scores';
import { ratings } from '../reviews/mine';
import { isSignedIn } from '../state/authNav';
import { useBU } from '../state/store';

export default function AccountScreen() {
  const { st: { shelf, profile } } = useBU(), list = BU.tastedList();
  // 내 취향은 맛을 아는 술이 있어야 볼 것이 있다. 좋아요와 배지는 이 기기의 기록에서 나오고, 관심과 리뷰는 계정에 있어 로그인해야 볼 수 있다
  const mine = shelf === 'taste' ? list.some((r) => flavorOf(r, ratings().get(r.id))) : isSignedIn(profile) || ((shelf === 'likes' || shelf === 'badges') && list.length > 0);
  return <ShelfStage tab="acct" open={mine ? shelf : null} Home={ProfileHome} />;
}
