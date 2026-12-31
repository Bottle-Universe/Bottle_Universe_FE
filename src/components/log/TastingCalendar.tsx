// 시음 달력 — 기록한 날에 그날 마신 술의 사진이 놓이고, 여러 병이면 사진이 좌우로 기울어 포개져 있다. 어느 달을 보고 어느 날을 골랐는지는 기록 탭의 첫 화면(LogHome)이 갖고, 고른 날의 술은 달력 바로 아래에 놓인다.
import React from 'react';
import { View } from 'react-native';
import { usePhoto } from '../../catalog/photos';
import type { TastedRecord } from '../../data/bottles';
import { dayName, monthName, monthOf, weeksOf } from '../../data/myLog';
import type { spanOf } from '../../data/myLog';
import { displayName } from '../../data/names';
import { tr } from '../../i18n';
import { C, ink, paper } from '../../theme/tokens';
import { BottleThumb } from '../BottleDisplay';
import { ChevronIcon } from '../Icons';
import { Press, Swap, Tone } from '../Motion';
import { Card, T } from '../ui';

const GRID = 232, PAD = 12; // 네 줄이든 여섯 줄이든 달력의 높이는 같다 — 달을 넘겨도 아래의 목록이 오르내리지 않는다
const SLIM = 0.87, ROUND = 9, SPREAD = 1.15; // 사진의 가로세로 비율과 둥근 귀퉁이, 포갠 사진이 한 장보다 옆으로 벌어지는 몫
const FILL = { position: 'absolute', left: 0, right: 0, top: 0 } as const;

// month 는 보고 있는 달, days 는 그달에 기록한 날마다 마신 술, day 는 고른 날(없으면 null)
export function TastingCalendar({ width, span, month, days, day, onMonth, onDay }: {
  width: number; span: NonNullable<ReturnType<typeof spanOf>>; month: number; days: ReadonlyMap<number, TastedRecord[]>; day: number | null; onMonth: (m: number) => void; onDay: (day: number) => void;
}) {
  const weeks = weeksOf(month), row = GRID / weeks.length, photo = Math.min(44, row - 3, ((width - PAD * 2) / 7 - 4) / SLIM / SPREAD); // 좁은 화면에서도 이웃한 날의 사진이 붙지 않게
  const today = monthOf(Date.now()) === month ? new Date().getDate() : 0;
  return (
    <Card solid style={{ paddingHorizontal: PAD, paddingTop: 5, paddingBottom: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 8 }}>
        <Tone on={monthName(month)} style={{ flex: 1 }}>{(name) => <T sb accessibilityRole="header" style={{ fontSize: 19, letterSpacing: -0.4 }}>{name}</T>}</Tone>
        <Turn label={tr('Previous month', '이전 달')} back off={month <= span.from} onPress={() => onMonth(month - 1)} />
        <Turn label={tr('Next month', '다음 달')} off={month >= span.till} onPress={() => onMonth(month + 1)} />
      </View>
      <View style={{ flexDirection: 'row', marginBottom: 5 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {tr('S M T W T F S', '일 월 화 수 목 금 토').split(' ').map((d, i) => <T key={i} maxFontSizeMultiplier={1.2} style={{ flex: 1, textAlign: 'center', fontSize: 12, color: ink(38) }}>{d}</T>)}
      </View>
      <View style={{ height: GRID }}>
        <Swap id={month} dy={0} sink={0} ms={240} out={150} style={FILL}>
          {weeks.map((week, w) => (
            <View key={w} style={{ flexDirection: 'row', height: row }}>
              {week.map((d, i) => {
                const of = d ? days.get(d) : undefined;
                return <View key={i} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>{d && (of ? <Day h={photo} date={dayName(month, d)} of={of} on={day === d} dim={!!day && day !== d} onPress={() => onDay(d)} /> : <Plain day={d} today={d === today} later={!!today && d > today} />)}</View>;
              })}
            </View>
          ))}
        </Swap>
      </View>
    </Card>
  );
}

function Turn({ label, back, off, onPress }: { label: string; back?: boolean; off: boolean; onPress: () => void }) {
  return (
    <Press accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: off }} disabled={off} onPress={onPress} scaleTo={0.86} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ transform: [{ rotate: back ? '180deg' : '0deg' }] }}><ChevronIcon size={17} color={ink(off ? 18 : 74)} /></View>
    </Press>
  );
}

const Plain = ({ day, today, later }: { day: number; today: boolean; later: boolean }) => (
  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <T sb={today} maxFontSizeMultiplier={1.2} style={{ fontSize: 13.5, color: today ? C.text : ink(later ? 26 : 48) }}>{day}</T>
  </View>
);

// 기록한 날 — 그날 마신 술의 사진. 여러 병이면 셋까지, 흩어 놓은 사진처럼 좌우로 조금씩 기울여 포갠다(먼저 마신 술이 맨 앞). 다른 날을 고르면 흐려져(dim), 고른 날만 또렷이 남는다
const FAN = [[[0, 0, 0]], [[-9, -0.15, 0], [9, 0.15, 0]], [[-3, 0, -0.02], [10, 0.14, 0.02], [-11, -0.14, 0.02]]]; // 한 장·두 장·세 장일 때 맨 앞의 사진부터 — 기울기(도)와 옆·아래로 비켜 놓는 몫
function Day({ h, date, of, on, dim, onPress }: { h: number; date: string; of: TastedRecord[]; on: boolean; dim: boolean; onPress: () => void }) {
  const w = h * SLIM, pile = of.slice(0, FAN.length), many = pile.length > 1, size = many ? 0.78 : 1;
  return (
    <Press accessibilityRole="button" accessibilityLabel={`${date}, ${many ? tr(`${of.length} drinks`, `${of.length}개`) : displayName(of[0])}`} accessibilityState={{ selected: on }} onPress={onPress} dim={dim} scaleTo={0.92} style={{ width: w, height: h }}>
      {pile.map((r, i) => {
        const [turn, aside, down] = FAN[pile.length - 1][i], at = { left: w * ((1 - size) / 2 + aside), top: h * ((1 - size) / 2 + down), width: w * size, height: h * size };
        // 기울인 변이 계단처럼 보이지 않게 iOS 에서는 한 장씩 그림으로 굳혀 돌린다
        return <View key={r.id} shouldRasterizeIOS={many} style={{ position: 'absolute', ...at, transform: [{ rotate: `${turn}deg` }] }}><Print r={r} h={at.height} round={many ? 7 : ROUND} back={i > 0} /></View>;
      }).reverse()}
    </Press>
  );
}
// 사진 한 장 — 상자색 테두리로 뒤의 것과 나뉘어 보이고, 뒤에 놓인 것(back)은 조금 어둡다
function Print({ r, h, round, back }: { r: TastedRecord; h: number; round: number; back: boolean }) {
  const uri = usePhoto(r.id), around = (by: number) => ({ position: 'absolute', left: -by, right: -by, top: -by, bottom: -by, borderRadius: round + by }) as const;
  return (
    <>
      <View style={{ ...around(1.5), backgroundColor: C.solid }} />
      <BottleThumb cat={r.cat} uri={uri} name={displayName(r)} height={h} round={round} />
      {back && <View style={{ ...around(0), backgroundColor: paper(10) }} />}
    </>
  );
}
