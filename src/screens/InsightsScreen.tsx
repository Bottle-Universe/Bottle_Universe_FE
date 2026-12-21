import { Cosmos } from '../components/Cosmos';
// InsightsScreen — 관리자·분석가 인사이트 콘솔 (인앱, 로컬 이벤트 집계).
// 요구명세 A1(커버리지)·A3(믹스)·A4(퍼널)·A5(경로/신뢰도)의 MVP 슬라이스.
// 집계 뷰만 표시(개인 식별 없음) — 실 백엔드 집계·k-익명·RBAC는 Phase 2.
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { readEvents, seedSampleEvents, clearEvents, AnalyticsEvent } from '../analytics/events';
import { computeInsights, Insights, MixItem, FunnelStep } from '../analytics/insights';
import { useBU } from '../state/store';
import { parentPage } from '../state/pages';
import { C, ink, radius } from '../theme/tokens';
import { Btn, CLOSE_BAR_H, CloseBar, NewsRule, Overline, T, useBarScroll } from '../components/ui';
import { locale, tr } from '../i18n';

const pctS = (x: number) => Math.round(x * 100) + '%';

// KPI 스탯 타일 — 헤드라인 숫자 (색이 아니라 큰 세리프 숫자로 크기=강조)
function Kpi({ value, label, accent }: { value: string; label: string; accent?: boolean }) {
  return (
    <View style={{ flex: 1 }}>
      <T sb style={{ fontSize: 25, lineHeight: 28, color: accent ? C.accent : C.text }}>{value}</T>
      <T style={{ fontSize: 10, color: ink(55), marginTop: 3 }}>{label}</T>
    </View>
  );
}

// 가로 막대 — 라벨(좌) · 트랙+채움(색) · 값(우). 얇은 마크 + 4px 라운드 엔드.
function BarRow({ label, value, max, color, sub }: { label: string; value: number; max: number; color: string; sub?: string }) {
  const w = max > 0 ? Math.max(2, (value / max) * 100) : 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }}>
      <T style={{ fontSize: 11.5, color: C.text, width: 88 }} numberOfLines={1}>{label}</T>
      <View style={{ flex: 1, height: 12, backgroundColor: ink(6), borderRadius: 3, overflow: 'hidden' }}>
        <View style={{ width: `${w}%`, height: '100%', backgroundColor: color, borderRadius: 3 }} />
      </View>
      <T sb style={{ fontSize: 11.5, color: ink(75), width: sub ? 62 : 34, textAlign: 'right' }}>
        {value.toLocaleString(locale())}{sub ? ' · ' + sub : ''}
      </T>
    </View>
  );
}

// 퍼널 — 단계별 감소 막대 + 직전 대비 전환율
function Funnel({ steps }: { steps: FunnelStep[] }) {
  const max = steps[0]?.count || 1;
  return (
    <View style={{ marginTop: 6 }}>
      {steps.map((s, i) => {
        const w = max > 0 ? Math.max(3, (s.count / max) * 100) : 0;
        return (
          <View key={s.key} style={{ marginTop: i ? 10 : 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
              <T sb style={{ fontSize: 12.5, color: C.text }}>{s.label}</T>
              <T sb style={{ fontSize: 13, color: C.text }}>{s.count.toLocaleString(locale())}</T>
              {i > 0 && <T style={{ fontSize: 10.5, color: C.accent700 }}>{tr('conv. ', '전환 ') + pctS(s.pct)}</T>}
            </View>
            <View style={{ height: 14, backgroundColor: ink(6), borderRadius: 3, overflow: 'hidden', marginTop: 4 }}>
              <View style={{ width: `${w}%`, height: '100%', backgroundColor: C.accent, borderRadius: 3, opacity: 1 - i * 0.22 }} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

// 커버리지 미터 — N / total 진행 막대
function Meter({ label, value, total, color }: { label: string; value: number; total: number; color: string }) {
  const w = total > 0 ? Math.min(100, (value / total) * 100) : 0;
  return (
    <View style={{ marginTop: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <T style={{ fontSize: 11.5, color: C.text }}>{label}</T>
        <T sb style={{ fontSize: 12, color: ink(78) }}>{value} <T style={{ fontSize: 10.5, color: ink(45) }}>/ {total} · {Math.round(w)}%</T></T>
      </View>
      <View style={{ height: 8, backgroundColor: ink(6), borderRadius: 3, overflow: 'hidden', marginTop: 5 }}>
        <View style={{ width: `${w}%`, height: '100%', backgroundColor: color, borderRadius: 3 }} />
      </View>
    </View>
  );
}

// 일별 활동 — 14일 세로 막대 (변화 추이)
function Activity({ data }: { data: { key: string; label: string; count: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <View style={{ marginTop: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 64 }}>
        {data.map((d) => (
          <View key={d.key} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
            <View style={{ width: '100%', height: `${(d.count / max) * 100}%`, minHeight: d.count ? 3 : 0, backgroundColor: C.accent, borderTopLeftRadius: 2, borderTopRightRadius: 2 }} />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
        <T style={{ fontSize: 9, color: ink(45) }}>{data[0]?.label}</T>
        <T style={{ fontSize: 9, color: ink(45) }}>{tr('Today', '오늘')}</T>
      </View>
    </View>
  );
}

function Section({ label }: { label: string }) {
  return <View style={{ marginTop: 24 }}><NewsRule left={label} /></View>;
}

export default function InsightsScreen() {
  const { set } = useBU();
  // 닫기 막대는 화면 위에 떠 있고, 내용이 밑으로 들어가면 흐려진다
  const bar = useBarScroll();
  const [ev, setEv] = useState<AnalyticsEvent[] | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => { readEvents().then(setEv); }, []);
  useEffect(() => { load(); }, [load]);

  const ins: Insights | null = ev ? computeInsights(ev) : null;
  const empty = !!ins && ins.totalEvents === 0;

  const doSeed = async () => { setBusy(true); await seedSampleEvents(); load(); setBusy(false); };
  const doClear = async () => { setBusy(true); await clearEvents(); load(); setBusy(false); };

  const catMax = ins ? Math.max(1, ...ins.catMix.map((m) => m.count)) : 1;
  const ctryMax = ins ? Math.max(1, ...ins.countryTop.map((m) => m.count)) : 1;
  const clMax = ins ? Math.max(1, ...ins.clusterMix.map((m) => m.count)) : 1;
  const pathTotal = ins ? ins.path.vlm + ins.path.manual : 0;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Cosmos />
      <ScrollView style={{ flex: 1 }} onScroll={bar.onScroll} scrollEventThrottle={bar.scrollEventThrottle} contentContainerStyle={{ paddingTop: CLOSE_BAR_H, paddingHorizontal: 22, paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
        <Overline>{tr('Bottle Universe · Admin console', 'Bottle Universe · 관리자 콘솔')}</Overline>
        <T sb style={{ fontSize: 24, letterSpacing: -0.4, marginTop: 4, marginBottom: 3 }}>{tr('Insights console', '인사이트 콘솔')}</T>
        <T style={{ fontSize: 11, color: ink(55), lineHeight: 16 }}>
          {ins ? tr(`Aggregate view · no personal identification (k-anonymous) · ${ins.totalEvents.toLocaleString(locale())} local events`, `집계 보기 · 개인 식별 없음 (k-익명성) · 로컬 이벤트 ${ins.totalEvents.toLocaleString(locale())}건`) : tr('Loading…', '불러오는 중…')}
        </T>

        {empty && (
          <View style={{ marginTop: 20, borderRadius: radius, padding: 16, backgroundColor: C.card }}>
            <T sb style={{ fontSize: 13 }}>{tr('No events to aggregate yet', '아직 집계할 이벤트가 없어요')}</T>
            <T style={{ fontSize: 11, color: ink(55), marginTop: 6, lineHeight: 17 }}>
              {tr('Scanning, registering, and viewing details build up events. Generate sample events to preview the console.', '스캔·등록·상세 보기를 하면 이벤트가 쌓여요. 샘플 이벤트를 만들어 콘솔을 미리 볼 수 있어요.')}
            </T>
            <Btn kind="primary" label={busy ? tr('Generating…', '만드는 중…') : tr('Generate sample events', '샘플 이벤트 만들기')} onPress={doSeed} disabled={busy} style={{ marginTop: 12, alignSelf: 'flex-start' }} textStyle={{ fontSize: 12.5 }} />
          </View>
        )}

        {ins && !empty && (
          <>
            {/* KPI */}
            <View style={{ flexDirection: 'row', gap: 12, marginTop: 22 }}>
              <Kpi value={ins.kpis.scans.toLocaleString(locale())} label={tr('Total scans', '전체 스캔')} />
              <Kpi value={pctS(ins.kpis.recognizeRate)} label={tr('Recognition rate', '인식률')} accent />
              <Kpi value={ins.kpis.registers.toLocaleString(locale())} label={tr('Registered', '등록')} />
              <Kpi value={ins.kpis.countries.toLocaleString(locale())} label={tr('Countries', '국가')} />
            </View>

            <Section label={tr('Recognition funnel (A4) — scan → recognize → register', '인식 퍼널 (A4) — 스캔 → 인식 → 등록')} />
            <Funnel steps={ins.funnel} />

            <Section label={tr('Category mix (A3) — by registration', '주종 구성 (A3) — 등록 기준')} />
            {ins.catMix.length ? ins.catMix.map((m: MixItem) => (
              <BarRow key={m.key} label={m.label} value={m.count} max={catMax} color={m.color} />
            )) : <T style={{ fontSize: 11, color: ink(45), marginTop: 8 }}>{tr('No registration data', '등록 데이터 없음')}</T>}

            <Section label={tr('Recognition path · confidence (A5)', '인식 경로 · 신뢰도 (A5)')} />
            <View style={{ flexDirection: 'row', gap: 16, marginTop: 8 }}>
              <Kpi value={pathTotal ? Math.round((ins.path.vlm / pathTotal) * 100) + '%' : '—'} label={tr('VLM path', 'VLM 경로')} accent />
              <Kpi value={pathTotal ? Math.round((ins.path.manual / pathTotal) * 100) + '%' : '—'} label={tr('Manual search', '직접 검색')} />
              <Kpi value={ins.path.avgConf ? ins.path.avgConf.toFixed(2) : '—'} label={tr('Avg. confidence', '평균 신뢰도')} />
            </View>
            <View style={{ marginTop: 6 }}>
              <BarRow label={tr('Recognized', '인식됨')} value={ins.path.recognized} max={ins.path.recognized + ins.path.noMatch || 1} color={C.accent} />
              <BarRow label={tr('No match', '못 찾음')} value={ins.path.noMatch} max={ins.path.recognized + ins.path.noMatch || 1} color={C.accent2} />
            </View>

            <Section label={tr('Top countries (A1/A3)', '상위 국가 (A1/A3)')} />
            {ins.countryTop.length ? ins.countryTop.map((m) => (
              <BarRow key={m.key} label={m.label} value={m.count} max={ctryMax} color={C.accent} />
            )) : <T style={{ fontSize: 11, color: ink(45), marginTop: 8 }}>{tr('No data', '데이터 없음')}</T>}

            <Section label={tr('Flavor family mix (A3)', '향미 계열 구성 (A3)')} />
            {ins.clusterMix.length ? ins.clusterMix.map((m) => (
              <BarRow key={m.key} label={m.label} value={m.count} max={clMax} color={C.accent2} />
            )) : <T style={{ fontSize: 11, color: ink(45), marginTop: 8 }}>{tr('No data', '데이터 없음')}</T>}

            <Section label={tr('Daily activity (last 14 days)', '일별 활동 (최근 14일)')} />
            <Activity data={ins.activity} />

            <Section label={tr('Coverage (A1)', '커버리지 (A1)')} />
            <Meter label={tr('Countries', '국가')} value={ins.coverage.countries} total={ins.coverage.countryTotal} color={C.green} />
            <Meter label={tr('Categories', '주종')} value={ins.coverage.cats} total={ins.coverage.catTotal} color={C.accent} />

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 26 }}>
              <Btn kind="ghost" label={tr('Regenerate samples', '샘플 다시 만들기')} onPress={doSeed} disabled={busy} textStyle={{ fontSize: 12 }} />
              <Btn kind="ghost" label={tr('Clear logs', '로그 지우기')} onPress={doClear} disabled={busy} textStyle={{ fontSize: 12 }} />
            </View>
            <T style={{ fontSize: 9.5, color: ink(40), marginTop: 14, lineHeight: 15 }}>
              {tr('Local event aggregation (MVP) · real backend daily aggregation, k-anonymity (k=10), RBAC, and audit logs land in Phase 2.', '로컬 이벤트 집계 (MVP) · 실제 백엔드 일별 집계, k-익명성 (k=10), RBAC, 감사 로그는 2단계에서 적용돼요.')}
            </T>
          </>
        )}
      </ScrollView>
      <CloseBar onPress={() => set({ page: parentPage('insights') })} scrolled={bar.scrolled} />
    </View>
  );
}
