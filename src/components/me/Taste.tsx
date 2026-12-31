// 내 취향 — 프로필 탭의 취향 카드에서 연다. 취향의 이름과 한마디, 육각 그래프, 그 맛이 나는 내 술, 가장 나다운 술과 의외인 술을 차례로 놓는다.
// 그래프에서 맛을 누르면 그 맛이 나는 내 술로 바뀌고, 주종을 고르면 그 주종의 모양으로 이어서 바뀐다. 무엇을 보고 어떻게 말하는지는 data/myTaste.ts 가 정한다.
import React, { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { BU } from '../../data/bottles';
import type { Cat, TastedRecord } from '../../data/bottles';
import { pairOf } from '../../data/myLog';
import { basisOf, kindsOf, likeOf, say, showing, strongest, tasteOf, typeOf } from '../../data/myTaste';
import { displayName } from '../../data/names';
import { tr } from '../../i18n';
import { useBU } from '../../state/store';
import { C, type as typography } from '../../theme/tokens';
import { useAtlasInsets, useScreenWidth } from '../../theme/useAtlasInsets';
import { COLS, GAP, Pic, SIDE, cellOf } from '../log/Pic';
import { shelfName, useOwn } from '../log/useLog';
import { PressScale, Swap, Tone } from '../Motion';
import { CLOSE_BAR_H, Card, CloseBar, SectionHeader, Segmented, T, useBarScroll } from '../ui';
import { PairRows } from './PairRows';
import { TasteGraph } from './TasteGraph';

const PAD = 18;

// covered 는 여기서 연 상세에 가려져 있는 동안
export function Taste({ covered, back, onBack, onOpen }: { covered: boolean; back: string; onBack: () => void; onOpen: (id: string) => void }) {
  const { st: { likes } } = useBU(), insets = useAtlasInsets(), width = useScreenWidth() - SIDE * 2, bar = useBarScroll();
  const own = useOwn(), pair = useMemo(() => pairOf(tasteOf(own, likes)), [own, likes]);
  const [kind, setKind] = useState<Cat | null>(null), [chosen, setChosen] = useState<number | null>(null); // 고른 맛. null 이면 가장 두드러지는 맛
  const cats = useMemo(() => kindsOf(own.map(({ r }) => r)), [own]);
  const cat = cats.some((k) => k.cat === kind) ? kind : null; // 그 주종의 마지막 기록을 지웠으면 전체로
  const mine = useMemo(() => tasteOf(own, likes, cat), [own, likes, cat]);
  if (!mine) return null;

  const pick = chosen ?? strongest(mine.sides);
  const go = (c: Cat | null) => { setKind(c); setChosen(null); };
  return (
    <View style={{ flex: 1 }}>
      <ScrollView scrollsToTop={!covered} onScroll={bar.onScroll} scrollEventThrottle={bar.scrollEventThrottle} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: CLOSE_BAR_H - 4, paddingHorizontal: SIDE, paddingBottom: insets.bottom + 90 }}>
        <T sb accessibilityRole="header" style={typography.title}>{shelfName('taste')}</T>
        <Tone on={basisOf(mine)}>{(basis) => <T style={{ ...typography.sub, color: C.muted }}>{basis}</T>}</Tone>
        <Card solid style={{ marginTop: 18, paddingVertical: PAD }}>
          <View style={{ paddingHorizontal: PAD }}>
            <Tone on={typeOf(mine)} ms={260}>{(name) => <T sb accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontSize: 26, letterSpacing: -0.6 }}>{name}</T>}</Tone>
            {/* 한 줄이든 두 줄이든 같은 높이로 — 아래의 것이 오르내리지 않게 */}
            <Tone on={say(mine)} ms={260}>{(words) => <T lineBreakStrategyIOS="hangul-word" style={{ minHeight: 42, marginTop: 4, fontSize: 14.5, lineHeight: 21, letterSpacing: -0.2, color: C.muted }}>{words}</T>}</Tone>
          </View>
          <View style={{ marginTop: 8 }}><TasteGraph width={width} sides={mine.sides} pick={pick} onPick={setChosen} /></View>
          {cats.length > 1 && (
            <Segmented<Cat | 'all'> role="button" value={cat ?? 'all'} options={[{ key: 'all', label: tr('All', '전체') }, ...cats.map(({ cat: c }) => ({ key: c, label: BU.cats[c].ko }))]}
              onChange={(k) => go(k === 'all' ? null : k)} round={18} fontSize={13} padY={7} style={{ marginTop: 14, marginHorizontal: PAD }} />
          )}
        </Card>
        <Tone on={likeOf(pick, cat)} ms={220}>{(t) => <SectionHeader title={t} style={{ marginTop: 26 }} />}</Tone>
        <Shots id={`${cat}:${pick}`} list={showing(mine, pick, COLS)} onOpen={onOpen} />
        {pair && <PairRows {...pair} onOpen={onOpen} style={{ marginTop: 26 }} />}
      </ScrollView>
      <CloseBar label={back} onPress={onBack} scrolled={bar.scrolled} />
    </View>
  );
}

// 그 맛이 나는 내 술 — 맛이나 주종을 바꾸면 앞의 사진은 그대로 흐려지고 새 사진이 떠오른다
function Shots({ id, list, onOpen }: { id: string; list: TastedRecord[]; onOpen: (id: string) => void }) {
  const cell = cellOf(useScreenWidth()), [h, setH] = useState(cell.h + 26); // 사진과 이름 한 줄
  return (
    <View style={{ height: h }}>
      <Swap id={id} dy={0} sink={0} style={{ position: 'absolute', left: 0, right: 0, top: 0 }} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
        {list.length ? (
          <View style={{ flexDirection: 'row', gap: GAP }}>
            {list.map((r) => <PressScale key={r.id} accessibilityRole="button" accessibilityLabel={displayName(r)} onPress={() => onOpen(r.id)} style={{ width: cell.w }}><Pic r={r} h={cell.h} small /></PressScale>)}
          </View>
        ) : (
          <Card solid style={{ minHeight: cell.h + 26, alignItems: 'center', justifyContent: 'center', padding: 18 }}>
            <T lineBreakStrategyIOS="hangul-word" style={{ fontSize: 14, lineHeight: 21, color: C.muted, textAlign: 'center' }}>{tr('You haven’t met one like this yet', '아직 이런 맛의 술은 만나지 않았어요')}</T>
          </Card>
        )}
      </Swap>
    </View>
  );
}
