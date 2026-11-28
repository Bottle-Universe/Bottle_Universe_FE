// 도전과제 탭 — 일일 과제(마젠타 메달) + 전체 과제(시안 메달)
// 진행 데이터는 실제 시음 기록(BU.tastedList — 계정별 DB 로드)에서 파생. 별도 상태 저장 없음.
import React, { useMemo } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { BU, Cat, TastedRecord } from '../data/bottles';
import { atlasIndex } from '../data/atlas';
import { C, ink, radius } from '../theme/tokens';
import { useBU } from '../state/store';
import { NewsRule, Overline, ProgressBar, T, Tag } from '../components/ui';
import StarField from '../components/StarField';
import { QuestIcon } from '../components/Icons';

// ── 과제 파생 계산 — AccountScreen과 공유 ──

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
  dailyQuests: QuestRow[];
  dailyDone: number;
  today: Date;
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
    { t: 'First taste', badge: 'Front Page', ic: 'news', d: 'Register your first bottle — from the scanner or the atlas', cur: Math.min(drunkArr.length, 1), max: 1, action: 'scan' },
    { t: 'World correspondent', badge: 'World Correspondent', ic: 'globe', d: 'Taste bottles from 6 countries — nations turn green on the globe', cur: Math.min(drunkCtry.length, 6), max: 6, action: 'globe' },
    { t: 'Four-color print', badge: 'Four-Color Print', ic: 'plates', d: 'C·M·Y·K — taste all four categories: sake, wine, beer, whisky', cur: Object.keys(catCnt).length, max: 4, action: 'globe' },
    { t: 'Sherry pilgrimage', badge: 'Sherry Pilgrim', ic: 'barrel', d: 'Taste 5 sherry-cask bottles', cur: Math.min(clCnt.sherry || 0, 5), max: 5, action: 'globe' },
    { t: 'Peat hunter', badge: 'Peat Hunter', ic: 'flame', d: 'Taste 3 peated · smoky bottles', cur: Math.min(clCnt.peat || 0, 3), max: 3, action: 'globe' },
    { t: 'Cask strength', badge: 'High Proof', ic: 'gauge', d: 'Taste 3 high-proof bottles at 55%+', cur: Math.min(abv55, 3), max: 3, action: 'globe' },
    { t: 'Deep dive', badge: 'Completist Editor', ic: 'flag', d: 'Taste 10 bottles from one country — a regional collector', cur: Math.min(maxPerCountry, 10), max: 10, action: 'globe' },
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

  // 일일 과제 — 날짜 시드 로테이션, "오늘 시음한 레코드(at 타임스탬프)" 기준
  const today = new Date();
  const isToday = (at?: number) => {
    if (!at) return false;
    const d = new Date(at);
    return d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate();
  };
  const todayTasted = drunkArr.filter((r) => isToday(r.at));
  const dSeed = today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate();
  const clKeys = Object.keys(BU.clusters);
  const pickCl = clKeys[dSeed % clKeys.length];
  const pickCat = (['sake', 'wine', 'beer', 'whisky'] as const)[dSeed % 4];
  const DDEF: Def[] = [
    { t: 'Taste of the day', ic: 'scan', d: 'Register one bottle today', cur: Math.min(todayTasted.length, 1), max: 1, action: 'scan' },
    { t: 'Flavor of the day — ' + (BU.clusters[pickCl] ? BU.clusters[pickCl].ko : ''), ic: 'flask', d: 'Taste one bottle from today’s flavor family', cur: todayTasted.some((r) => r.cl === pickCl) ? 1 : 0, max: 1, action: 'globe' },
    { t: 'Category of the day — ' + BU.cats[pickCat].ko, ic: 'wine', d: 'Taste one bottle of today’s category', cur: todayTasted.some((r) => r.cat === pickCat) ? 1 : 0, max: 1, action: 'globe' },
  ];
  const dailyQuests = DDEF.map(toRow);
  const dailyDone = dailyQuests.filter((q) => q.done).length;

  return { drunkArr, ctryKeys, drunkCtry, catCnt, clCnt, quests, questDone, dailyQuests, dailyDone, today };
}

// ── 메달 34px 원 (two: 마젠타 계열 = 일일 과제) ──
function Medal({ ic, done, two }: { ic: string; done: boolean; two?: boolean }) {
  const bg = done ? (two ? C.accent2 : C.accent) : two ? C.accent2_100 : C.accent100;
  const fg = done ? C.bg : two ? C.accent2_800 : C.accent800;
  return (
    <View style={{ width: 34, height: 34, borderRadius: 17, marginTop: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: bg }}>
      <QuestIcon ic={ic} size={17} color={fg} />
    </View>
  );
}

// ── 과제 행 (two: 일일 과제 — 마젠타 링크·태그, 진행바 없음) ──
function QuestRowView({ q, two }: { q: QuestRow; two?: boolean }) {
  const { set } = useBU();
  const linkColor = two ? C.accent2_700 : C.accent700;
  const linkPress = two ? C.accent2_800 : C.accent800;
  const linkTop = two ? 7 : 8;
  const actLabel = q.action === 'scan' ? 'Open scanner →' : q.action === 'globe' ? 'Register from the globe →' : '';
  const onAct = () => {
    if (q.action === 'scan') set({ tab: 'scan' });
    else if (q.action === 'globe') set({ tab: 'universe', uniMode: 'globe', sel: null, focus: null });
  };
  return (
    <View style={{ flexDirection: 'row', gap: 12, paddingVertical: two ? 13 : 14, borderBottomWidth: 1, borderBottomColor: ink(8) }}>
      <Medal ic={q.ic} done={q.done} two={two} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T sb style={{ flex: 1, fontSize: two ? 14 : 14.5, minWidth: 0 }}>{q.t}</T>
          {q.done ? (
            <Tag kind={two ? 'accent2' : 'accent'}>Done</Tag>
          ) : (
            <T sb style={{ fontSize: 11.5, color: ink(55) }}>{q.cur + ' / ' + q.max}</T>
          )}
        </View>
        <T style={{ fontSize: 11.5, lineHeight: 17.25, color: ink(55), marginTop: 3 }}>{q.d}</T>
        {!two && !q.done && <ProgressBar pct={q.pct} style={{ marginTop: 9 }} />}
        {!q.done && q.action && (
          <Pressable onPress={onAct} style={{ marginTop: linkTop, alignSelf: 'flex-start' }} hitSlop={4}>
            {({ pressed }) => (
              <T style={{ fontSize: 11.5, color: pressed ? linkPress : linkColor }}>{actLabel}</T>
            )}
          </Pressable>
        )}
        {!two && q.done && !!q.badge && (
          <T style={{ fontSize: 10.5, color: ink(55), marginTop: 6 }}>{'Badge “' + q.badge + '” — printed to your account'}</T>
        )}
      </View>
    </View>
  );
}

export default function QuestsScreen() {
  const { st } = useBU();
  // st.dataVersion — BU.drunk 변경(스캔 등록) 시 재계산 트리거
  const qd = useMemo(() => computeQuestData(st.registered), [st.registered, st.dataVersion]);
  const { quests, questDone, dailyQuests, dailyDone, today } = qd;
  const dailyPct = dailyQuests.length ? Math.round((dailyDone / dailyQuests.length) * 100) : 0;
  const overallPct = quests.length ? Math.round((questDone / quests.length) * 100) : 0;
  const dailyReset = today.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' · resets at midnight';

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ paddingTop: 64, paddingHorizontal: 22, paddingBottom: 116 }}
    >
      <StarField seed={3} />
      <Overline>Bottle Universe</Overline>
      <T sb style={{ fontSize: 24, letterSpacing: -0.4, marginTop: 4, marginBottom: 3 }}>Quests</T>
      <T style={{ fontSize: 11, color: ink(55) }}>Try new bottles and collect badges</T>

      {/* 진행 요약 카드 — 일일(마젠타) · 전체(시안) */}
      <View style={{ marginTop: 18, borderWidth: 1, borderColor: C.neutral200, borderRadius: radius, backgroundColor: C.card, padding: 14 }}>
        <View style={{ marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
            <T sb style={{ fontSize: 11.5 }}>Daily quests</T>
            <T style={{ fontSize: 11, color: ink(55) }}>{dailyDone + ' / ' + dailyQuests.length}</T>
          </View>
          <ProgressBar pct={dailyPct} color={C.accent2} />
        </View>
        <View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
            <T sb style={{ fontSize: 11.5 }}>All badges</T>
            <T style={{ fontSize: 11, color: ink(55) }}>{questDone + ' / ' + quests.length}</T>
          </View>
          <ProgressBar pct={overallPct} color={C.accent} />
        </View>
      </View>

      <View style={{ marginTop: 26 }}>
        <NewsRule left="Daily quests" right={dailyReset} />
      </View>
      <View>
        {dailyQuests.map((q) => (
          <QuestRowView key={q.t} q={q} two />
        ))}
      </View>

      <View style={{ marginTop: 30 }}>
        <NewsRule left="All quests — full record" right={questDone + ' / ' + quests.length + ' badges'} />
      </View>
      <View>
        {quests.map((q) => (
          <QuestRowView key={q.t} q={q} />
        ))}
      </View>
    </ScrollView>
  );
}
