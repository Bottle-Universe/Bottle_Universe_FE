// ReportScreen (U1) — 취향 리포트. "내 취향이 무엇인가"에 대한 단일 화면 답. 시음 레코드 집계.
import React, { useMemo } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { BU } from '../data/bottles';
import { tasteProfile } from '../analytics/taste';
import { useBU } from '../state/store';
import { C, ink } from '../theme/tokens';
import { Btn, CloseBar, NewsRule, Overline, ProgressBar, T, TableRow } from '../components/ui';
import RadarChart from '../components/RadarChart';
import { useRemote } from '../lib/useRemote';
import { LEVEL_EN, getTasteReport } from '../catalog/api';
import { canSync } from '../collection/api';
import { AXIS_INFO } from '../reviews/axes';
import type { FlavorAxis } from '../reviews/axes';

const CAT_KO: Record<string, string> = { sake: 'Sake', wine: 'Wine', beer: 'Beer', whisky: 'Whisky' };

function Bar({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  const w = max > 0 ? Math.max(3, (value / max) * 100) : 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }}>
      <T style={{ fontSize: 11.5, color: C.text, width: 96 }} numberOfLines={1}>{label}</T>
      <View style={{ flex: 1, height: 12, backgroundColor: ink(6), borderRadius: 3, overflow: 'hidden' }}>
        <View style={{ width: `${w}%`, height: '100%', backgroundColor: color, borderRadius: 3 }} />
      </View>
      <T sb style={{ fontSize: 11.5, color: ink(75), width: 30, textAlign: 'right' }}>{value}</T>
    </View>
  );
}

function Section({ label }: { label: string }) { return <View style={{ marginTop: 26 }}><NewsRule left={label} /></View>; }

const axisNames = (axes: FlavorAxis[]) => axes.map((a) => AXIS_INFO[a].label).join(', ');

// 서버 취향 리포트(GET /v1/users/me/taste-report) — 마셔 본 바틀들의 15축 향미 특징(리뷰·AI 평가 평균). 로그인 계정만.
// 서버 문구(summary_text 등, 한국어)는 쓰지 않고 축·수준으로 영어 문장을 만든다.
function ServerTasteReport({ refreshKey }: { refreshKey: string }) {
  const r = useRemote(refreshKey, getTasteReport);
  const rep = r.data;
  if (r.error) {
    return (
      <>
        <Section label="Flavor character — from reviews" />
        <T style={{ fontSize: 11.5, color: ink(55), marginTop: 10, lineHeight: 17 }}>Couldn’t load your account’s flavor report right now.</T>
        <Btn kind="ghost" label="Try again" onPress={r.reload} style={{ alignSelf: 'flex-start', marginLeft: -5, marginTop: 4 }} textStyle={{ fontSize: 12 }} />
      </>
    );
  }
  if (!rep) return r.loading ? (<><Section label="Flavor character — from reviews" /><T style={{ fontSize: 11.5, color: ink(55), marginTop: 10 }}>Loading…</T></>) : null;
  const axes = rep.axes.filter((a) => a.average != null).sort((a, b) => (b.average as number) - (a.average as number));
  const shifted = rep.earlierTop.length > 0 && rep.recentTop.length > 0 && axisNames(rep.earlierTop) !== axisNames(rep.recentTop);
  return (
    <>
      <Section label="Flavor character — from reviews" />
      <T style={{ fontSize: 11, color: ink(55), marginTop: 8, lineHeight: 16 }}>
        {`${rep.flavorProductCount} of ${rep.tastedCount} tasted bottles have flavor data · averages 0–10`}
      </T>
      {!rep.enoughData || !axes.length ? (
        <T style={{ fontSize: 12, color: ink(60), marginTop: 10, lineHeight: 18 }}>
          Not enough flavor data yet — as more of your bottles get reviews, their flavor character will appear here.
        </T>
      ) : (
        <>
          {rep.topAxes.length > 0 && (
            <View style={{ marginTop: 12, borderLeftWidth: 2, borderLeftColor: C.accent, paddingLeft: 12 }}>
              <T style={{ fontSize: 8.5, letterSpacing: 8.5 * 0.16, textTransform: 'uppercase', color: ink(55) }}>Stands out</T>
              <T style={{ fontSize: 13, color: ink(82), marginTop: 4, lineHeight: 19 }}>
                {rep.topAxes.map((a) => AXIS_INFO[a.axis].label + (a.level ? ` (${LEVEL_EN[a.level].toLowerCase()})` : '')).join(', ')}
              </T>
            </View>
          )}
          {shifted && (
            <View style={{ marginTop: 14, borderLeftWidth: 2, borderLeftColor: C.accent2, paddingLeft: 12 }}>
              <T style={{ fontSize: 8.5, letterSpacing: 8.5 * 0.16, textTransform: 'uppercase', color: ink(55) }}>Lately</T>
              <T style={{ fontSize: 13, color: ink(82), marginTop: 4, lineHeight: 19 }}>
                {`Earlier: ${axisNames(rep.earlierTop)} → Recently: ${axisNames(rep.recentTop)}`}
              </T>
            </View>
          )}
          {axes.map((a) => (
            <View key={a.axis} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }}>
              <T style={{ fontSize: 11.5, color: C.text, width: 96 }} numberOfLines={1}>{AXIS_INFO[a.axis].label}</T>
              <View style={{ flex: 1, height: 12, backgroundColor: ink(6), borderRadius: 3, overflow: 'hidden' }}>
                <View style={{ width: `${Math.max(3, Math.min(10, a.average as number) * 10)}%`, height: '100%', backgroundColor: C.accent, borderRadius: 3 }} />
              </View>
              <T sb style={{ fontSize: 11.5, color: ink(75), width: 30, textAlign: 'right' }}>{(a.average as number).toFixed(1)}</T>
            </View>
          ))}
        </>
      )}
      <T style={{ fontSize: 9.5, color: ink(40), marginTop: 12, lineHeight: 15 }}>
        Flavor character describes the bottles you’ve tasted — it isn’t a preference score.
      </T>
    </>
  );
}

export default function ReportScreen() {
  const { st, set } = useBU();
  const tp = useMemo(() => tasteProfile(BU.tastedList()), [st.dataVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const catMax = Math.max(1, ...tp.catMix.map((m) => m.count));
  const clMax = Math.max(1, ...tp.clMix.map((m) => m.count));
  const signedIn = !!st.profile && !st.profile.ghost && canSync();

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <CloseBar onPress={() => set({ page: null })} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 0, paddingHorizontal: 22, paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
        <Overline>Bottle Universe · My taste</Overline>
        <T sb style={{ fontSize: 24, letterSpacing: -0.4, marginTop: 4, marginBottom: 3 }}>Taste report</T>

        {tp.count < 3 ? (
          <View style={{ marginTop: 18 }}>
            <T style={{ fontSize: 12, color: ink(60), lineHeight: 18 }}>
              {tp.count} / 3 tastings · your taste report unlocks after 3. Scan a label or record a tasting from the atlas.
            </T>
            <ProgressBar pct={Math.round((tp.count / 3) * 100)} style={{ marginTop: 12 }} />
            <Btn kind="primary" label="Open scanner" onPress={() => set({ page: null, tab: 'scan' })} style={{ marginTop: 16, alignSelf: 'flex-start' }} textStyle={{ fontSize: 12.5 }} />
          </View>
        ) : (
          <>
            <T style={{ fontSize: 11, color: ink(55) }}>{tp.count} tastings · 6-axis flavor profile</T>

            {tp.radar && (
              <View style={{ alignItems: 'center', marginTop: 10 }}>
                <RadarChart values={tp.radar} />
              </View>
            )}

            <Section label="Signature taste" />
            <View style={{ marginTop: 2 }}>
              <TableRow k="Top category" v={tp.topCatKo} />
              <TableRow k="Top flavor family" v={tp.topClKo} />
              <TableRow k="Avg. ABV" v={tp.avgAbv} />
              <TableRow k="Countries" v={tp.countries + ''} last />
            </View>

            {!!tp.change && (
              <View style={{ marginTop: 20, borderLeftWidth: 2, borderLeftColor: C.accent, paddingLeft: 12 }}>
                <T style={{ fontSize: 8.5, letterSpacing: 8.5 * 0.16, textTransform: 'uppercase', color: ink(55) }}>Taste shift</T>
                <T style={{ fontSize: 13, color: ink(82), marginTop: 4, lineHeight: 19 }}>{tp.change}</T>
              </View>
            )}

            {signedIn && <ServerTasteReport refreshKey={`${st.profile?.sub || ''}:${st.dataVersion}`} />}

            <Section label="Category mix" />
            {tp.catMix.map((m) => <Bar key={m.key} label={m.label} value={m.count} max={catMax} color={m.color} />)}

            <Section label="Flavor families" />
            {tp.clMix.map((m) => <Bar key={m.key} label={m.label} value={m.count} max={clMax} color={C.accent2} />)}

            <Section label="Tastings behind this profile" />
            <View style={{ marginTop: 2 }}>
              {tp.evidence.map((r) => (
                <Pressable
                  key={r.id}
                  onPress={() => set({ detailId: r.id, page: 'detail', backTo: 'report' })}
                  style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: ink(8) }, pressed && { opacity: 0.55 }]}
                >
                  <View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: BU.cats[r.cat].color }} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T sb style={{ fontSize: 13 }} numberOfLines={1}>{r.n}</T>
                    <T style={{ fontSize: 10.5, color: ink(55) }}>{CAT_KO[r.cat] + ' · ' + ((BU.clusters[r.cl] && BU.clusters[r.cl].ko) || r.cl)}</T>
                  </View>
                  <T style={{ fontSize: 11, color: ink(45) }}>›</T>
                </Pressable>
              ))}
            </View>

            <T style={{ fontSize: 9.5, color: ink(40), marginTop: 20, lineHeight: 15 }}>
              The 6 flavor axes are approximations derived from tasted flavor families · no price or valuation is provided.
            </T>
          </>
        )}
      </ScrollView>
    </View>
  );
}
