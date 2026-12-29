// 서브 화면이 쌓이는 자리 — 상세, 취향 리포트, 스캔 기록, 설정, 인사이트, 내 우주 영상, 로그인.
// 열면 아래에서 올라오고, 닫으면 살짝 내려앉으며 사라져 밑의 화면이 드러난다.
// 목록에서 상세를 열면 목록은 그대로 밑에 깔아 둔다. 돌아왔을 때 보던 자리가 그대로다.
import React, { memo, useCallback, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { SwapLayer } from '../components/Motion';
import { useLang } from '../i18n';
import type { Lang } from '../i18n';
import { Still, useBU } from '../state/store';
import type { BUState } from '../state/store';
import AuthScreen from './AuthScreen';
import DetailScreen from './DetailScreen';
import InsightsScreen from './InsightsScreen';
import RecapScreen from './RecapScreen';
import ReportScreen from './ReportScreen';
import ScansScreen from './ScansScreen';
import SettingsScreen from './SettingsScreen';

type Page = NonNullable<BUState['page']>;
const SCREENS: Record<Page, React.ComponentType> = {
  detail: DetailScreen, insights: InsightsScreen, report: ReportScreen, scans: ScansScreen, settings: SettingsScreen, recap: RecapScreen, auth: AuthScreen,
};

// id 는 화면의 이름. 상세는 바틀마다 달라, 비슷한 바틀을 열면 새 상세가 그 위로 올라온다.
// spent 는 새 화면에 자리를 내준 것 — 새 화면이 다 올라올 때까지만 밑에 둔다
export interface Layer { key: number; page: Page; id: string; state: 'open' | 'spent' | 'leaving' }

// 보여 줄 화면이 바뀌었을 때의 다음 모습. 이미 쌓여 있는 화면이면 그 위의 것만 물러난다
export function turn(layers: Layer[], page: Page | null, id: string, key: number): Layer[] {
  const open = layers.filter((l) => l.state === 'open'), top = open[open.length - 1], at = open.findIndex((l) => l.id === id);
  if (page && at < 0) return [...layers.map((l): Layer => (l === top && l.page === page ? { ...l, state: 'spent' } : l)), { key, page, id, state: 'open' }];
  return layers.filter((l) => l.state !== 'open' || l === top || open.indexOf(l) <= at).map((l): Layer => (l.state === 'spent' || l === top ? { ...l, state: 'leaving' } : l));
}

// 상태는 화면이 스스로 읽으므로, 여기서 다시 그릴 까닭은 언어가 바뀔 때뿐이다
const Body = memo(function Body({ page }: { page: Page; lang: Lang }) {
  const Screen = SCREENS[page];
  return <Screen />;
});

export default function Pages() {
  const { st: { page, detailId } } = useBU(), lang = useLang();
  const id = page === 'detail' ? `detail:${detailId}` : page ?? '';
  const [layers, setLayers] = useState<Layer[]>([]), count = useRef(0);
  const topOf = (all: Layer[]) => all.filter((l) => l.state === 'open').pop();
  let shown = layers;
  if ((topOf(layers)?.id ?? '') !== id) { shown = turn(layers, page, id, ++count.current); setLayers(shown); }
  const top = topOf(shown);
  const settle = useCallback((key: number) => setLayers((all) => (all.some((l) => l.state === 'spent' && l.key < key) ? all.filter((l) => l.state !== 'spent' || l.key > key) : all)), []);
  const gone = useCallback((key: number) => setLayers((all) => all.filter((l) => l.key !== key)), []);
  return shown.map((l) => {
    const covered = l.state !== 'leaving' && l !== top, recap = l.page === 'recap'; // 영상 화면은 우주가 비치는 시트라, 나타나고 물러나는 움직임을 스스로 맡는다
    return (
      <SwapLayer key={l.key} name={l.key} leaving={l.state === 'leaving'} covered={covered} onIn={settle} onGone={gone} enter={!recap} dy={36} sink={recap ? 0 : 28} ms={420} out={240} style={FILL}>
        <Still on={covered}><Body page={l.page} lang={lang} /></Still>
      </SwapLayer>
    );
  });
}
const FILL = [StyleSheet.absoluteFill, { zIndex: 5 }];
