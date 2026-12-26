import React from 'react';
import GlassTabs from './GlassTabs';
import { AtlasTabIcon, AcctTabIcon, QuestsTabIcon, ScanTabIcon, UniverseTabIcon } from './Icons';
import { Tab, useBU } from '../state/store';
import { tr } from '../i18n';

const TABS: { key: Tab; label: () => string; Icon: typeof ScanTabIcon }[] = [
  { key: 'universe', label: () => tr('Universe', '우주'), Icon: UniverseTabIcon },
  { key: 'atlas', label: () => tr('Atlas', '도감'), Icon: AtlasTabIcon },
  { key: 'scan', label: () => tr('Scan', '스캔'), Icon: ScanTabIcon },
  { key: 'quests', label: () => tr('Quests', '과제'), Icon: QuestsTabIcon },
  { key: 'acct', label: () => tr('Me', '나'), Icon: AcctTabIcon },
];

export default function TabBar() {
  const { st, set } = useBU();
  return <GlassTabs tabs={TABS.map((t) => ({ ...t, label: t.label() }))} value={st.tab} onChange={(tab) => set({ tab })} />;
}
