import { useAtlasInsets } from '../theme/useAtlasInsets';
// 도전과제 탭 — 주별 과제(마젠타 메달) + 전체 과제(시안 메달)
// 진행 데이터는 실제 시음 기록(BU.tastedList — 계정별 DB 로드)에서 파생. 별도 상태 저장 없음.
import React, { useMemo, useState } from 'react';
import { Animated, ScrollView, View, useWindowDimensions } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { BU, Cat, TastedRecord } from '../data/bottles';
import { atlasIndex } from '../data/atlas';
import { C, ink, radius, shadow } from '../theme/tokens';
import { useBU } from '../state/store';
import { Btn, Card, Divider, Overline, ProgressBar, SectionHeader, T, Tag } from '../components/ui';
import { PressScale, Reveal, useGrow } from '../components/Motion';
import { CheckIcon, ChevronIcon, QuestIcon } from '../components/Icons';
import { locale, tr, useLang } from '../i18n';
import { weekIndex, weekStart } from '../lib/week';

// ── 과제 파생 계산 — AccountScreen과 공유 ──

// 향미 계열이 속한 주종 — 여기 없는 계열(셰리·피트·럼 등)은 위스키·증류주
const CL_CAT: Record<string, Cat> = {
  belgian: 'beer', hoppy: 'beer', stout: 'beer', lager: 'beer', ginjo: 'sake', junmai: 'sake', white: 'wine', red: 'wine', spark: 'wine',
};

export type QuestAction = 'scan' | 'globe' | null;
export interface QuestRow {
  t: string; // 타이틀
  d: string; // 설명
  ic: string; // QIC 아이콘 키
  badge?: string; // 달성 시 배지 이름 (전체 과제만)
  cur: number;
  max: number;
  done: boolean;
  pct: number; // 진행률 0-100
  action: QuestAction; // 미달성 시 안내 액션 (스캐너/지구본)
}

export interface QuestData {
  drunkArr: TastedRecord[]; // 시음 레코드 (시드+데이터셋)
  ctryKeys: string[]; // 도감 전체 국가(바틀 있는 나라 — 서버 기준)
  drunkCtry: string[]; // 시음한 국가 iso
  catCnt: Partial<Record<Cat, number>>;
  clCnt: Record<string, number>;
  quests: QuestRow[];
  questDone: number;
  weeklyQuests: QuestRow[];
  weeklyDone: number;
  weekEnd: Date; // 이번 주 과제의 마지막 날(일요일)
}

export function computeQuestData(registered: string[]): QuestData {
  void registered;
  const drunkArr = BU.tastedList(); // 실제 시음 레코드
  const drunkByCtry = BU.drunkByCountry(); // {iso: 시음 수}
  const drunkCtry = Object.keys(drunkByCtry);
  const ctryKeys = Object.keys(atlasIndex().countries); // 도감 국가(서버 기준, 오프라인이면 앱 데이터)
  const catCnt: Partial<Record<Cat, number>> = {};
  const clCnt: Record<string, number> = {};
  drunkArr.forEach((r) => {
    catCnt[r.cat] = (catCnt[r.cat] || 0) + 1;
    clCnt[r.cl] = (clCnt[r.cl] || 0) + 1;
  });
  const abv55 = drunkArr.filter((r) => (r.abv ?? 0) >= 55).length;
  const maxPerCountry = drunkCtry.reduce((m, k) => Math.max(m, drunkByCtry[k]), 0);

  interface Def { t: string; badge?: string; ic: string; d: string; cur: number; max: number; action?: QuestAction }
  const QDEF: Def[] = [
    { t: tr('First light', '첫 번째 별'), badge: tr('First Light', '첫 번째 별'), ic: 'news', d: tr('Register your first bottle — from the scanner or the atlas', '첫 바틀을 등록하세요 — 스캐너나 도감에서'), cur: Math.min(drunkArr.length, 1), max: 1, action: 'scan' },
    { t: tr('World explorer', '세계 탐험가'), badge: tr('World Explorer', '세계 탐험가'), ic: 'globe', d: tr('Taste bottles from 6 countries — nations turn green on the globe', '6개국의 바틀을 시음하세요 — 지구본에서 나라가 초록색으로 바뀌어요'), cur: Math.min(drunkCtry.length, 6), max: 6, action: 'globe' },
    { t: tr('Flavor spectrum', '향미 스펙트럼'), badge: tr('Flavor Spectrum', '향미 스펙트럼'), ic: 'plates', d: tr('Explore all four categories: sake, wine, beer, whisky', '사케, 와인, 맥주, 위스키 네 주종을 모두 시음하세요'), cur: Object.keys(catCnt).length, max: 4, action: 'globe' },
    { t: tr('Sherry pilgrimage', '셰리 순례'), badge: tr('Sherry Pilgrim', '셰리 순례자'), ic: 'barrel', d: tr('Taste 5 sherry-cask bottles', '셰리 캐스크 바틀 5개를 시음하세요'), cur: Math.min(clCnt.sherry || 0, 5), max: 5, action: 'globe' },
    { t: tr('Peat hunter', '피트 헌터'), badge: tr('Peat Hunter', '피트 헌터'), ic: 'flame', d: tr('Taste 3 peated · smoky bottles', '피트 · 스모키 바틀 3개를 시음하세요'), cur: Math.min(clCnt.peat || 0, 3), max: 3, action: 'globe' },
    { t: tr('Cask strength', '캐스크 스트렝스'), badge: tr('High Proof', '하이 프루프'), ic: 'gauge', d: tr('Taste 3 high-proof bottles at 55%+', '도수 55% 이상 바틀 3개를 시음하세요'), cur: Math.min(abv55, 3), max: 3, action: 'globe' },
    { t: tr('Deep dive', '한 나라 깊이 파기'), badge: tr('Regional Explorer', '지역 탐험가'), ic: 'flag', d: tr('Taste 10 bottles from one country — a regional collector', '한 나라의 바틀 10개를 시음하세요 — 지역 수집가'), cur: Math.min(maxPerCountry, 10), max: 10, action: 'globe' },
  ];
  const toRow = (q: Def): QuestRow => {
    const done = q.cur >= q.max;
    return {
      t: q.t, d: q.d, ic: q.ic, badge: q.badge, cur: q.cur, max: q.max, done,
      pct: Math.round((q.cur / q.max) * 100),
      action: done ? null : (q.action ?? null),
    };
  };
  const quests = QDEF.map(toRow);
  const questDone = quests.filter((q) => q.done).length;

  // 주별 과제 — 주 번호로 돌아가며 고르고, 이번 주(월~일)에 시음한 레코드(at 타임스탬프)만 센다
  const now = new Date();
  const from = weekStart(now).getTime();
  const next = weekStart(now, 1);
  const weekTasted = drunkArr.filter((r) => !!r.at && r.at >= from && r.at < next.getTime());
  const week = weekIndex(now);
  const clKeys = Object.keys(BU.clusters);
  const pickCl = clKeys[week % clKeys.length];
  // 향미 계열과 다른 주종을 골라 한 병으로 두 과제가 함께 끝나지 않게 한다
  const cats = (['sake', 'wine', 'beer', 'whisky'] as const).filter((c) => c !== (CL_CAT[pickCl] ?? 'whisky'));
  const pickCat = cats[week % cats.length];
  const WDEF: Def[] = [
    { t: tr('Tastings', '이번 주 시음'), ic: 'scan', d: tr('Register 3 bottles this week', '이번 주에 바틀 3개를 등록하세요'), cur: Math.min(weekTasted.length, 3), max: 3, action: 'scan' },
    { t: tr('Flavor — ', '이번 주 향미 — ') + BU.clusters[pickCl].ko, ic: 'flask', d: tr('Taste one bottle from this week’s flavor family', '이번 주 향미 계열 바틀 하나를 시음하세요'), cur: weekTasted.some((r) => r.cl === pickCl) ? 1 : 0, max: 1, action: 'globe' },
    { t: tr('Category — ', '이번 주 주종 — ') + BU.cats[pickCat].ko, ic: 'wine', d: tr('Taste one bottle of this week’s category', '이번 주 주종 바틀 하나를 시음하세요'), cur: weekTasted.some((r) => r.cat === pickCat) ? 1 : 0, max: 1, action: 'globe' },
  ];
  const weeklyQuests = WDEF.map(toRow);
  const weeklyDone = weeklyQuests.filter((q) => q.done).length;
  const weekEnd = new Date(next.getFullYear(), next.getMonth(), next.getDate() - 1);

  return { drunkArr, ctryKeys, drunkCtry, catCnt, clCnt, quests, questDone, weeklyQuests, weeklyDone, weekEnd };
}

// ── 진행 링 — 처음 보일 때 0에서 차오른다 ──
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function Ring({ size, stroke, pct, color, track = ink(12), children, delay = 200 }: {
  size: number; stroke: number; pct: number; color: string; track?: string; children?: React.ReactNode; delay?: number;
}) {
  const r = (size - stroke) / 2;
  const len = 2 * Math.PI * r;
  const grow = useGrow(delay, 1100);
  const offset = grow.interpolate({ inputRange: [0, 1], outputRange: [len, len * (1 - Math.max(0, Math.min(1, pct / 100)))] });
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        {pct > 0 && (
          <AnimatedCircle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none"
            strokeLinecap="round" strokeDasharray={`${len} ${len}`} strokeDashoffset={offset} />
        )}
      </Svg>
      {children}
    </View>
  );
}

function questGo(set: ReturnType<typeof useBU>['set'], action: QuestAction) {
  if (action === 'scan') set({ tab: 'scan' });
  else if (action === 'globe') set({ tab: 'universe', uniMode: 'globe', sel: null, focus: null });
}
const actLabel = (a: QuestAction) => a === 'scan' ? tr('Scan', '스캔') : a === 'globe' ? tr('Globe', '지구본') : '';

// ── 요약 — 배지 진행 링 + 다음 목표 + 이번 주 진행 ──
function Summary({ quests, questDone, weekly, weeklyDone, next }: {
  quests: QuestRow[]; questDone: number; weekly: QuestRow[]; weeklyDone: number; next?: QuestRow;
}) {
  const pct = quests.length ? (questDone / quests.length) * 100 : 0;
  return (
    <Card pad={18} style={{ marginTop: 24, flexDirection: 'row', alignItems: 'center', gap: 18 }}>
      <Ring size={96} stroke={7} pct={pct} color={C.accent}>
        <T sb style={{ fontSize: 26, letterSpacing: -0.5 }}>{questDone}<T style={{ fontSize: 15, color: C.muted }}>{' / ' + quests.length}</T></T>
        <T style={{ fontSize: 11, color: C.muted, marginTop: 1 }}>{tr('badges', '배지')}</T>
      </Ring>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T style={{ fontSize: 11.5, color: C.muted }}>{next ? tr('Next badge', '다음 배지') : tr('All badges earned', '모든 배지를 모았어요')}</T>
        {next && (
          <>
            <T sb numberOfLines={1} style={{ fontSize: 16, marginTop: 3 }}>{next.t}</T>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
              <ProgressBar pct={next.pct} height={5} style={{ flex: 1 }} />
              <T style={{ fontSize: 12, color: C.muted, fontVariant: ['tabular-nums'] }}>{next.cur + '/' + next.max}</T>
            </View>
          </>
        )}
        <View style={{ height: 1, backgroundColor: ink(10), marginVertical: 13 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T style={{ fontSize: 11.5, color: C.muted, flex: 1 }}>{tr('This week', '이번 주 과제')}</T>
          {weekly.map((q) => (
            <View key={q.ic} style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: q.done ? C.accent2 : ink(16) }} />
          ))}
          <T sb style={{ fontSize: 12, marginLeft: 2, fontVariant: ['tabular-nums'] }}>{weeklyDone + '/' + weekly.length}</T>
        </View>
      </View>
    </Card>
  );
}

// ── 이번 주 과제 한 줄 — 줄 전체를 누르면 바로 해당 화면으로 ──
function WeeklyRow({ q }: { q: QuestRow }) {
  const { set } = useBU();
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 16 }}>
      <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: q.done ? C.accent2 : C.accent2_100 }}>
        <QuestIcon ic={q.ic} size={19} color={q.done ? C.night : C.accent2_800} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T sb numberOfLines={1} style={{ fontSize: 15, color: q.done ? C.muted : C.text }}>{q.t}</T>
        <T numberOfLines={2} style={{ fontSize: 12.5, lineHeight: 18, color: C.muted, marginTop: 2 }}>{q.d}</T>
        {q.max > 1 && !q.done && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 7 }}>
            <ProgressBar pct={q.pct} height={4} style={{ flex: 1 }} />
            <T style={{ fontSize: 12, color: C.muted, fontVariant: ['tabular-nums'] }}>{q.cur + '/' + q.max}</T>
          </View>
        )}
      </View>
      {q.done ? (
        <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: C.accent2, alignItems: 'center', justifyContent: 'center' }}>
          <CheckIcon size={13} color={C.night} />
        </View>
      ) : q.action ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingLeft: 11, paddingRight: 7, paddingVertical: 6, borderRadius: 16, backgroundColor: C.elevated }}>
          <T sb style={{ fontSize: 12 }}>{actLabel(q.action)}</T>
          <ChevronIcon size={12} color={C.text} />
        </View>
      ) : null}
    </View>
  );
  if (q.done || !q.action) return body;
  return (
    <PressScale scaleTo={0.98} onPress={() => questGo(set, q.action)} accessibilityRole="button" accessibilityLabel={q.t + ', ' + actLabel(q.action)}>
      {body}
    </PressScale>
  );
}

// ── 배지 타일 — 획득하면 빛나는 메달, 아니면 진행 링 ──
function BadgeTile({ q, w, on, onPress }: { q: QuestRow; w: number; on: boolean; onPress: () => void }) {
  return (
    <PressScale onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={q.badge || q.t}
      style={{ width: w, alignItems: 'center', paddingVertical: 12, paddingHorizontal: 4, borderRadius: 18, backgroundColor: on ? C.elevated : 'transparent' }}>
      {q.done ? (
        <View style={[{ width: 58, height: 58, borderRadius: 29, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' }, shadow.md, { shadowColor: '#ffd9a8', shadowOpacity: 0.45, shadowRadius: 14 }]}>
          <QuestIcon ic={q.ic} size={26} color={C.night} />
        </View>
      ) : (
        <Ring size={58} stroke={3} pct={q.pct} color={C.accent700} track={ink(10)} delay={350}>
          <QuestIcon ic={q.ic} size={24} color={ink(q.cur > 0 ? 80 : 45)} />
        </Ring>
      )}
      <T sb numberOfLines={2} style={{ fontSize: 11.5, lineHeight: 15, textAlign: 'center', marginTop: 9, color: q.done ? C.text : ink(80) }}>{q.badge || q.t}</T>
      <T style={{ fontSize: 10.5, color: q.done ? C.accent700 : C.muted, marginTop: 2, fontVariant: ['tabular-nums'] }}>
        {q.done ? tr('Earned', '획득') : q.cur + ' / ' + q.max}
      </T>
    </PressScale>
  );
}

// ── 고른 배지의 설명과 바로가기 ──
function BadgeDetail({ q }: { q: QuestRow }) {
  const { set } = useBU();
  return (
    <Reveal dy={8}>
      <Card pad={18} style={{ marginTop: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T sb style={{ flex: 1, fontSize: 17 }}>{q.t}</T>
          {q.done ? <Tag>{tr('Earned', '획득 완료')}</Tag> : <T sb style={{ fontSize: 13, color: C.muted, fontVariant: ['tabular-nums'] }}>{q.cur + ' / ' + q.max}</T>}
        </View>
        <T style={{ fontSize: 14, lineHeight: 21, color: C.muted, marginTop: 6 }}>{q.d}</T>
        {q.done ? (
          <T style={{ fontSize: 12.5, color: C.accent700, marginTop: 12 }}>{tr('Added to your account', '내 계정에 배지가 추가됐어요')}</T>
        ) : (
          <>
            <ProgressBar pct={q.pct} height={5} style={{ marginTop: 14 }} />
            {q.action && (
              <Btn kind="primary" label={q.action === 'scan' ? tr('Open scanner', '스캐너 열기') : tr('Find on the globe', '지구본에서 찾기')}
                onPress={() => questGo(set, q.action)} style={{ marginTop: 16, alignSelf: 'flex-start' }} textStyle={{ fontSize: 13.5 }} />
            )}
          </>
        )}
      </Card>
    </Reveal>
  );
}

export default function QuestsScreen() {
  const insets = useAtlasInsets();
  const { width } = useWindowDimensions();
  const { st } = useBU();
  // st.dataVersion — BU.drunk 변경(스캔 등록) 시 재계산 트리거
  const lang = useLang(); // 과제 제목·설명이 언어에 따라 달라 다시 계산
  const week = weekIndex(new Date()); // 앱을 켜 둔 채 월요일이 되면 새 과제로 다시 계산
  const qd = useMemo(() => computeQuestData(st.registered), [st.registered, st.dataVersion, lang, week]);
  const { quests, questDone, weeklyQuests, weeklyDone, weekEnd } = qd;
  const until = weekEnd.toLocaleDateString(locale(), { month: 'short', day: 'numeric', weekday: 'short' });
  // 다음 목표 — 진행률이 가장 높은 미완료 과제
  const next = useMemo(() => quests.filter((q) => !q.done).sort((a, b) => b.pct - a.pct)[0], [quests]);
  const [pick, setPick] = useState<string | null>(null);
  const sel = quests.find((q) => q.ic === pick) || next || quests[0];
  const tileW = Math.floor((Math.min(width, 520) - 44 - 3 * 4) / 4);

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingTop: insets.headerTop, paddingHorizontal: 22, paddingBottom: 130 }}
      showsVerticalScrollIndicator={false}
    >
      <Reveal index={0}>
        <Overline>Bottle Universe</Overline>
        <T sb style={{ fontSize: 28, letterSpacing: -0.6, marginTop: 4, marginBottom: 3 }}>{tr('Quests', '도전과제')}</T>
        <T style={{ fontSize: 13, color: C.muted }}>{tr('Try new bottles and collect badges', '새로운 바틀을 맛보고 배지를 모아 보세요')}</T>
      </Reveal>

      <Reveal index={1}>
        <Summary quests={quests} questDone={questDone} weekly={weeklyQuests} weeklyDone={weeklyDone} next={next} />
      </Reveal>

      <Reveal index={2}>
        <SectionHeader title={tr('This week', '이번 주 과제')} right={tr(`Until ${until}`, `${until}까지`)} />
        <Card>
          {weeklyQuests.map((q, i) => (
            <View key={q.ic}>
              {i > 0 && <Divider inset={70} />}
              <WeeklyRow q={q} />
            </View>
          ))}
        </Card>
      </Reveal>

      <Reveal index={3}>
        <SectionHeader title={tr('Badge collection', '배지 컬렉션')} right={questDone + ' / ' + quests.length} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          {quests.map((q) => (
            <BadgeTile key={q.ic} q={q} w={tileW} on={sel?.ic === q.ic} onPress={() => setPick(q.ic)} />
          ))}
        </View>
        {sel && <BadgeDetail key={sel.ic} q={sel} />}
      </Reveal>
    </ScrollView>
  );
}
