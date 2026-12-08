// 커스텀 탭바 — 94% 종이색, 상단 헤어라인, 4탭 duotone 아이콘 (우주 다크 모드에서도 종이색 유지)
import React from 'react';
import { Platform, Pressable, View } from 'react-native';
import { C, ink } from '../theme/tokens';
import { T } from './ui';
import { AcctTabIcon, QuestsTabIcon, ScanTabIcon, UniverseTabIcon } from './Icons';
import { Tab, useBU } from '../state/store';
import { tr } from '../i18n';

const TABS: { key: Tab; label: () => string; Icon: typeof ScanTabIcon }[] = [
  { key: 'scan', label: () => tr('Scan', '스캔'), Icon: ScanTabIcon },
  { key: 'universe', label: () => tr('Universe', '우주'), Icon: UniverseTabIcon },
  { key: 'quests', label: () => tr('Quests', '도전과제'), Icon: QuestsTabIcon },
  { key: 'acct', label: () => tr('Account', '계정'), Icon: AcctTabIcon },
];

export default function TabBar() {
  const { st, set } = useBU();
  return (
    <View
      style={{
        position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 3,
        flexDirection: 'row', backgroundColor: 'rgba(16,19,34,0.97)',
        borderTopWidth: 1, borderTopColor: C.neutral200,
        // 홈 인디케이터 영역 확보 (iOS는 조금 더). safe-area 미의존 — 번들 안정.
        paddingTop: 8, paddingBottom: Platform.OS === 'ios' ? 30 : 16,
      }}
    >
      {TABS.map(({ key, label, Icon }) => {
        const on = st.tab === key;
        const color = on ? C.accent : ink(38);
        return (
          <Pressable
            key={key}
            onPress={() => set({ tab: key })}
            style={{ flex: 1, alignItems: 'center', gap: 3, paddingVertical: 4 }}
          >
            <Icon size={22} color={color} />
            <T style={{ fontSize: 10.5, color }}>{label()}</T>
          </Pressable>
        );
      })}
    </View>
  );
}
