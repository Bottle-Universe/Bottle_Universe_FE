// 기록 탭의 첫 화면 — 시음 달력, 최근 마신 술 셋, 숫자로 본 기록. '전체 보기'를 누르면 마신 술의 전체 목록(LogShelf)이, 술을 누르면 상세가 열린다.
// 달력에서 날을 고르면 최근 마신 술의 자리에 그날 마신 술이 놓이고, 그날을 다시 누르면 돌아온다.
import React, { useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { dayName, daysOf, spanOf, storiesOf } from '../../data/myLog';
import { displayName } from '../../data/names';
import { tr } from '../../i18n';
import { useToday } from '../../lib/useToday';
import { C, type as typography } from '../../theme/tokens';
import { useAtlasInsets, useScreenWidth } from '../../theme/useAtlasInsets';
import { SearchIcon } from '../Icons';
import { PressScale, Tone } from '../Motion';
import { Overline, RoundBtn, T, TextLink } from '../ui';
import { Empty } from './Notes';
import { COLS, GAP, Pic, SIDE, cellOf } from './Pic';
import type { HomeProps } from './ShelfStage';
import { Stories } from './Stories';
import type { Scrolled } from './Stories';
import { TastingCalendar } from './TastingCalendar';

export function LogHome(p: HomeProps) {
  const insets = useAtlasInsets(), scrolled: Scrolled = useRef(null);
  return (
    <ScrollView scrollsToTop={!p.still} onScroll={(e) => scrolled.current?.(e.nativeEvent.contentOffset.y)} scrollEventThrottle={32} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: insets.headerTop, paddingHorizontal: SIDE, paddingBottom: insets.bottom + 90 }}>
      <Feed {...p} scrolled={scrolled} />
    </ScrollView>
  );
}
const Feed = React.memo(function Feed({ log, onOpen, onTab, scrolled }: HomeProps & { scrolled: Scrolled }) {
  const insets = useAtlasInsets(), width = useScreenWidth(), cell = cellOf(width), { records } = log, n = records.length, stories = useMemo(() => storiesOf(records), [records]);

  // 달력 — 마지막으로 기록한 달부터. 보던 달의 기록을 지워 넘겨 볼 수 없는 달이 되면 가까운 달로 옮긴다. chosen 은 고른 날 — 옮겨 간 달의 같은 날이 골라지지 않게 달까지 적는다
  const today = useToday(), span = useMemo(() => spanOf(records), [records, today]), [asked, setAsked] = useState<number | null>(null), [chosen, setChosen] = useState<{ month: number; day: number } | null>(null); // eslint-disable-line react-hooks/exhaustive-deps
  const month = span ? Math.min(Math.max(asked ?? span.last, span.from), span.till) : 0, days = useMemo(() => daysOf(records, month), [records, month]), only = chosen?.month === month && days.has(chosen.day) ? chosen.day : null;
  const picked = only ? `${month}/${only}` : '', read = (on: string) => { const [m, d] = on.split('/').map(Number); return { m, d, of: on ? daysOf(records, m).get(d) ?? [] : records.slice(0, COLS) }; }; // 바뀌는 동안에는 앞의 것도 함께 그린다

  return (
    <>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View style={{ flexShrink: 1 }}>
          <Overline>Bottle Universe</Overline>
          <T sb accessibilityRole="header" style={typography.title}>{tr('Log', '기록')}</T>
        </View>
        {n > 0 && <RoundBtn label={tr('Search log', '기록 검색')} onPress={() => onOpen('book', true)} style={{ marginRight: insets.headerRight }}>{() => <SearchIcon size={18} color={C.text} />}</RoundBtn>}
      </View>

      {!n && (
        <Empty title={tr('No tastings yet', '아직 시음한 바틀이 없어요')} text={tr('Scan a label, or find one to try in Discover', '라벨을 스캔하거나 탐색 탭에서 마실 바틀을 찾아보세요')}
          action={tr('Scan a label', '라벨 스캔하기')} onAction={() => onTab('scan')} other={tr('Browse bottles', '바틀 둘러보기')} onOther={() => onTab('find')} />
      )}
      {span && (
        <View style={{ marginTop: 14 }}>
          <TastingCalendar width={width - SIDE * 2} span={span} month={month} days={days} day={only} onMonth={(m) => { setAsked(m); setChosen(null); }} onDay={(day) => setChosen(day === only ? null : { month, day })} />
        </View>
      )}

      {n > 0 && (
        <View style={{ marginTop: 20 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 11 }}>
            <Tone on={picked} ms={220} style={{ flexShrink: 1 }}>
              {(on) => {
                const { m, d, of } = read(on);
                return (
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 7, paddingHorizontal: 2 }}>
                    <T sb accessibilityRole="header" numberOfLines={1} style={{ fontSize: 19, letterSpacing: -0.4 }}>{on ? dayName(m, d) : tr('Recently tasted', '최근 마신 술')}</T>
                    {!!on && of.length > 1 && <T style={{ fontSize: 15, color: C.neutral400 }}>{of.length}</T>}
                  </View>
                );
              }}
            </Tone>
            <TextLink label={tr('See all ›', '전체 보기 ›')} onPress={() => onOpen('book')} />
          </View>
          <Tone on={picked} ms={220}>
            {/* 하나씩 눌러 상세를 연다. 그날의 술이 많으면 옆으로 밀어 본다 */}
            {(on) => (
              <ScrollView horizontal alwaysBounceHorizontal={false} showsHorizontalScrollIndicator={false} scrollsToTop={false} style={{ marginHorizontal: -SIDE }} contentContainerStyle={{ gap: GAP, paddingHorizontal: SIDE }}>
                {read(on).of.map((r) => (
                  <PressScale key={r.id} accessibilityRole="button" accessibilityLabel={`${displayName(r)}, ${r.meta}`} onPress={() => log.show(r.id)} style={{ width: cell.w }}><Pic r={r} h={cell.h} small /></PressScale>
                ))}
              </ScrollView>
            )}
          </Tone>
        </View>
      )}

      {stories.length > 0 && <Stories list={stories} width={width - SIDE * 2} scrolled={scrolled} onOpen={log.show} />}
    </>
  );
}, (_, next) => next.still);
