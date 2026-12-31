// 앱의 다섯 탭 — 마신 술은 우주(하늘)와 기록(달력, 마신 술, 숫자로 본 기록)에, 마실 술은 탐색에, 내 취향과 내가 남긴 것(좋아요·관심·리뷰·배지)은 프로필에 있다. 스캔은 한가운데의 둥근 버튼
import React from 'react';
import { StyleSheet } from 'react-native';
import GlassTabs from './GlassTabs';
import { AcctTabIcon, AtlasTabIcon, FindTabIcon, ScanTabIcon, UniverseTabIcon } from './Icons';
import { Swap } from './Motion';
import { Tab, useBU } from '../state/store';
import { tr } from '../i18n';

const TABS: { key: Tab; label: () => string; Icon: typeof ScanTabIcon; round?: boolean }[] = [
  { key: 'universe', label: () => tr('Universe', '우주'), Icon: UniverseTabIcon },
  { key: 'atlas', label: () => tr('Log', '기록'), Icon: AtlasTabIcon },
  { key: 'scan', label: () => tr('Scan', '스캔'), Icon: ScanTabIcon, round: true },
  { key: 'find', label: () => tr('Discover', '탐색'), Icon: FindTabIcon },
  { key: 'acct', label: () => tr('Profile', '프로필'), Icon: AcctTabIcon },
];

// 거둘 때는 아래로 내려앉는다. 좋아요 고르기도 상세처럼 화면 전체를 쓰고 위의 뒤로로 나가므로, 그동안에는 거둔다
export default function TabBar({ show = true, covered = false }: { show?: boolean; covered?: boolean }) {
  const { st, set } = useBU();
  return (
    <Swap id={show && !st.liking ? 'tabs' : null} covered={covered} enter={false} sink={34} out={200} through style={[StyleSheet.absoluteFill, { zIndex: 3 }]}>
      {/* 보고 있는 탭을 다시 누르면 그 탭에서 열어 둔 것(탐색의 이름 검색과 길잡이가 권한 술, 기록의 전체 목록)을 닫고 처음 모습으로 */}
      <GlassTabs tabs={TABS.map((t) => ({ ...t, label: t.label() }))} value={st.tab} onChange={(tab) => set({ tab, finding: null, shelf: null })} />
    </Swap>
  );
}
