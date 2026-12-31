// 시음 달력 — 기록한 날에 그날 마신 술의 사진이 놓인다. 어느 달을 보고 어느 날을 골랐는지는 기록 탭이 갖고, 그 술은 달력 아래의 목록(DayGroup)에 놓인다.
import React from 'react';
import { View } from 'react-native';
import { usePhoto } from '../../catalog/photos';
import type { TastedRecord } from '../../data/bottles';
import { dayName, monthName, monthOf, weeksOf } from '../../data/myLog';
import type { spanOf } from '../../data/myLog';
import { displayName } from '../../data/names';
import { tr } from '../../i18n';
import { C, ink } from '../../theme/tokens';
import { BottleThumb } from '../BottleDisplay';
import { ChevronIcon } from '../Icons';
import { Press, PressScale, Swap, Tone } from '../Motion';
import { Card, T } from '../ui';

const GRID = 252, PAD = 16; // 네 줄이든 여섯 줄이든 달력의 높이는 같다 — 달을 넘겨도 아래의 목록이 오르내리지 않는다
const SLIM = 0.87; // 사진의 가로세로 비율
const FILL = { position: 'absolute', left: 0, right: 0, top: 0 } as const;

// month 는 보고 있는 달, days 는 그달에 기록한 날마다 마신 술, day 는 고른 날(없으면 null)
export function TastingCalendar({ width, span, month, days, day, onMonth, onDay }: {
  width: number; span: NonNullable<ReturnType<typeof spanOf>>; month: number; days: ReadonlyMap<number, TastedRecord[]>; day: number | null; onMonth: (m: number) => void; onDay: (day: number) => void;
}) {
  const weeks = weeksOf(month), row = GRID / weeks.length, photo = Math.min(46, row - 4, ((width - PAD * 2) / 7 - 4) / SLIM); // 좁은 화면에서도 이웃한 날의 사진이 붙지 않게
  const today = monthOf(Date.now()) === month ? new Date().getDate() : 0;
  return (
    <Card solid style={{ paddingHorizontal: PAD, paddingVertical: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Turn label={tr('Previous month', '이전 달')} back off={month <= span.from} onPress={() => onMonth(month - 1)} />
        <Tone on={monthName(month)}>{(name) => <T sb accessibilityRole="header" style={{ fontSize: 17, letterSpacing: -0.4, textAlign: 'center' }}>{name}</T>}</Tone>
        <Turn label={tr('Next month', '다음 달')} off={month >= span.till} onPress={() => onMonth(month + 1)} />
      </View>
      <View style={{ flexDirection: 'row', marginTop: 4, marginBottom: 8 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {tr('S M T W T F S', '일 월 화 수 목 금 토').split(' ').map((d, i) => <T key={i} maxFontSizeMultiplier={1.2} style={{ flex: 1, textAlign: 'center', fontSize: 12, color: ink(42) }}>{d}</T>)}
      </View>
      <View style={{ height: GRID }}>
        <Swap id={month} dy={0} sink={0} ms={240} out={150} style={FILL}>
          {weeks.map((week, w) => (
            <View key={w} style={{ flexDirection: 'row', height: row }}>
              {week.map((d, i) => {
                const of = d ? days.get(d) : undefined;
                return <View key={i} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>{d && (of ? <Day h={photo} date={dayName(month, d)} of={of} on={day === d} onPress={() => onDay(d)} /> : <Plain day={d} today={d === today} />)}</View>;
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

const Plain = ({ day, today }: { day: number; today: boolean }) => (
  <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <T sb={today} maxFontSizeMultiplier={1.2} style={{ fontSize: 13.5, color: today ? C.text : ink(56) }}>{day}</T>
  </View>
);

// 기록한 날 — 그날 처음 마신 술의 사진. 여러 병이면 몇 병인지 귀퉁이에 적는다. 고르면 둘레가 켜진다
function Day({ h, date, of, on, onPress }: { h: number; date: string; of: TastedRecord[]; on: boolean; onPress: () => void }) {
  const [r] = of, name = displayName(r), uri = usePhoto(r.id), many = of.length > 1;
  return (
    <PressScale accessibilityRole="button" accessibilityLabel={`${date}, ${many ? tr(`${of.length} drinks`, `${of.length}개`) : name}`} accessibilityState={{ selected: on }} onPress={onPress} scaleTo={0.92}>
      <View style={{ width: h * SLIM, height: h, borderRadius: 10, overflow: 'hidden' }}><BottleThumb cat={r.cat} uri={uri} name={name} height={h} /></View>
      {on && <View style={{ position: 'absolute', left: -2, right: -2, top: -2, bottom: -2, borderRadius: 12, borderWidth: 2, borderColor: C.gold }} />}
      {many && (
        <View style={{ position: 'absolute', right: -5, top: -5, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: C.accent }}>
          <T maxFontSizeMultiplier={1} style={{ fontFamily: 'PretendardSemiBold', fontSize: 11, lineHeight: 14, color: C.night }}>{of.length}</T>
        </View>
      )}
    </PressScale>
  );
}
