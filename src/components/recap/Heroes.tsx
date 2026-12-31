// 내 우주의 주인공 — 영상에서 앞세울 술. 만들기 전 시트의 한 줄(HeroRow)과, 거기서 여는 고르기 화면(HeroPicker).
// 고르기는 '좋아요 고르기'처럼 누르는 대로 바로 바뀐다. 모두 빼면 알아서 고르던 것으로 돌아간다.
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, View } from 'react-native';
import { usePhoto } from '../../catalog/photos';
import type { TastedRecord } from '../../data/bottles';
import type { Likes } from '../../data/db';
import { displayName } from '../../data/names';
import { tr } from '../../i18n';
import { HEROES, ranked } from '../../recap/heroes';
import { C, paper, type as typography } from '../../theme/tokens';
import { useAtlasInsets, useScreenWidth } from '../../theme/useAtlasInsets';
import { BottleThumb } from '../BottleDisplay';
import { COLS, GAP, Pic, SIDE, cellOf } from '../log/Pic';
import { Pop, PressScale, Tone } from '../Motion';
import { CLOSE_BAR_H, CloseBar, T, TextLink, useBarScroll } from '../ui';

const SEAT = 8; // 시트에 늘어놓은 사진 사이의 틈
function Seat({ r, w }: { r: TastedRecord; w: number }) {
  return <View style={{ width: w }}><BottleThumb cat={r.cat} uri={usePhoto(r.id)} name={displayName(r)} height={Math.round(w * 1.08)} round={12} /></View>;
}
export function HeroRow({ heroes, onPress }: { heroes: TastedRecord[]; onPress: () => void }) {
  const w = Math.floor((useScreenWidth() - SIDE * 2 - SEAT * (HEROES - 1)) / HEROES);
  return (
    <PressScale onPress={onPress} accessibilityRole="button" accessibilityLabel={tr('Starring in my universe', '내 우주의 주인공들')} accessibilityHint={tr('Choose other bottles', '다른 술로 바꾸기')} accessibilityValue={{ text: heroes.map(displayName).join(', ') }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
        <T sb style={{ fontSize: 15 }}>{tr('Starring in my universe', '내 우주의 주인공들')}</T>
        <TextLink label={tr('Change', '바꾸기')} onPress={onPress} />
      </View>
      <View style={{ flexDirection: 'row', gap: SEAT }}>{heroes.map((r) => <Seat key={r.id} r={r} w={w} />)}</View>
    </PressScale>
  );
}

// 영상은 고른 차례대로 보여 주므로, 사진 귀퉁이의 동그라미에 그 차례를 적는다
export function HeroPicker({ records, likes, picked, onPick, onBack }: { records: TastedRecord[]; likes: Likes; picked: string[]; onPick: (ids: string[]) => void; onBack: () => void }) {
  const insets = useAtlasInsets(), cell = cellOf(useScreenWidth()), bar = useBarScroll(), full = picked.length >= HEROES;
  const [first] = useState(likes), rows = useMemo(() => { const list = ranked(records, first); return Array.from({ length: Math.ceil(list.length / COLS) }, (_, i) => ({ id: list[i * COLS].id, cells: list.slice(i * COLS, (i + 1) * COLS) })); }, [records, first]);
  const now = useRef(picked); now.current = picked;
  const turn = useCallback((id: string) => { const had = now.current; if (had.includes(id)) onPick(had.filter((x) => x !== id)); else if (had.length < HEROES) onPick([...had, id]); }, [onPick]);
  return (
    <View accessibilityViewIsModal style={{ flex: 1 }}>
      <FlatList
        data={rows} keyExtractor={(x) => x.id} extraData={picked} showsVerticalScrollIndicator={false}
        initialNumToRender={6} maxToRenderPerBatch={3} updateCellsBatchingPeriod={16} windowSize={5}
        onScroll={bar.onScroll} scrollEventThrottle={bar.scrollEventThrottle} contentContainerStyle={{ paddingTop: CLOSE_BAR_H - 4, paddingHorizontal: SIDE, paddingBottom: insets.bottom + 30 }}
        ListHeaderComponent={
          <View style={{ paddingBottom: 2 }}>
            <T sb accessibilityRole="header" style={typography.title}>{tr('Pick the stars', '주인공 고르기')}</T>
            <Tone on={`${picked.length} / ${HEROES}`}>{(say) => <T accessibilityLiveRegion="polite" style={{ ...typography.sub, color: C.muted }}>{say}</T>}</Tone>
          </View>
        }
        renderItem={({ item }) => (
          <View style={{ flexDirection: 'row', gap: GAP, marginTop: 16 }}>
            {item.cells.map((r) => <Choice key={r.id} r={r} w={cell.w} h={cell.h} turn={picked.indexOf(r.id) + 1} full={full} onPress={turn} />)}
          </View>
        )} />
      <CloseBar label={tr('← Back', '← 뒤로')} onPress={onBack} scrolled={bar.scrolled} />
    </View>
  );
}

// turn: 몇 번째로 고른 것인지(고르지 않았으면 0)
const Choice = React.memo(function Choice({ r, w, h, turn, full, onPress }: { r: TastedRecord; w: number; h: number; turn: number; full: boolean; onPress: (id: string) => void }) {
  const on = turn > 0, off = full && !on;
  return (
    <PressScale disabled={off} accessibilityRole="checkbox" accessibilityLabel={displayName(r)} accessibilityState={{ checked: on, disabled: off }} onPress={() => onPress(r.id)} style={{ width: w }}>
      <Tone on={off}>{(off) => <View style={{ opacity: off ? 0.4 : 1 }}><Pic r={r} h={h} /></View>}</Tone>
      <View pointerEvents="none" style={{ position: 'absolute', top: 7, right: 7 }}>
        <Pop on={on}>
          <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', borderColor: C.text, backgroundColor: on ? C.text : paper(40), opacity: off ? 0.4 : 1 }}>
            {on && <T sb style={{ fontSize: 14, lineHeight: 18, color: C.night, fontVariant: ['tabular-nums'] }}>{String(turn)}</T>}
          </View>
        </Pop>
      </View>
    </PressScale>
  );
});
