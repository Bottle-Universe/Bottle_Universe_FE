// 상세 화면의 서버 섹션 — 상품 정보(GET /v1/products/{id}), 향미 평균(…/flavor), 비슷한 바틀(…/recommendations).
// 모두 로그인 없이 된다. 서버 상품이 아니거나 실패하면 앱이 가진 데이터만 보여 준다.
// 서버 한국어 문구는 쓰지 않는다 — 축은 AXIS_INFO 영어 이름, 주종은 앱 표기.
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BU, Cat } from '../data/bottles';
import { C, ink } from '../theme/tokens';
import { BottleThumb } from '../components/BottleDisplay';
import { BottleName } from '../components/BottleName';
import { displayName } from '../data/names';
import type { Names } from '../data/names';
import { Press, Reveal, smoothNext } from '../components/Motion';
import RadarChart from '../components/RadarChart';
import { Card, Divider, ProgressBar, SectionHeader, T, Tag } from '../components/ui';
import { AXIS_INFO, FLAVOR_AXES } from '../reviews/axes';
import type { FlavorAxis, FlavorScores } from '../reviews/axes';
import { intensityWord } from '../reviews/focus';
import { styleShown } from '../lib/detailText';
import { ProductDetail, ProductFlavor, ProductRef, Recommendations } from '../catalog/api';
import type { Answer } from '../catalog/useAnswer';
import { getLang, tr } from '../i18n';
import { countryName } from '../data/dogam';
import { PRODUCT_DESCRIPTION_ENABLED } from '../auth/features';

const HANGUL = /[가-힣]/;
// 서버 문구 — 한국어 화면에서는 그대로, 영어 화면에서는 한국어 원문을 숨긴다
const shown = (v: string | null | undefined): string => (v && (getLang() === 'ko' || !HANGUL.test(v)) ? v : '');
const CAT_KEY: Record<string, Cat> = { 위스키: 'whisky', 증류주: 'whisky', 와인: 'wine', 맥주: 'beer', 사케: 'sake' };
export const catOf = (category: string): Cat | null => CAT_KEY[category.trim()] ?? null;

// 처음에 보여 줄 향미 줄 수 — 나머지는 섹션 제목 옆 버튼으로 펼친다
const TOP_AXES = 5;

// ── 기본 정보: 지역·스타일·빈티지·도수를 표 하나로 + 소개. 위쪽 바틀 정보에 이미 나온 말은 다시 쓰지 않는다 ──
// country: 앱이 아는 나라(위쪽 줄에 이미 보임). 있으면 표에는 지역만, 없으면 서버 나라 + 지역을 원산지로.
// shownAbove: 위쪽 부제 칸들 — 스타일이 거기 이미 있으면 뺀다.
export function ProductInfo({ remote, country = '', region = '', about = '', source = '', shownAbove = [] }: {
  remote: Answer<ProductDetail>; country?: string; region?: string; about?: string; source?: string; shownAbove?: readonly string[];
}) {
  const p = remote.data;
  const serverCtry = !p ? '' : getLang() === 'ko' ? (p.origin.iso ? countryName(p.origin.iso) : '') || p.origin.country || p.origin.nameEn : p.origin.nameEn;
  const reg = region || shown(p?.origin.region);
  const facts: [string, string][] = [
    // 나라를 위에서 이미 보여 줬으면 지역만 — "일본 · 후쿠이현"을 또 쓰지 않는다
    country ? [tr('Region', '지역'), reg] : [tr('Origin', '원산지'), [serverCtry, reg].filter(Boolean).join(' · ')],
    [tr('Style', '스타일'), styleShown(p?.style, getLang() === 'ko' ? 'ko' : 'en', shownAbove)],
    [tr('Vintage', '빈티지'), p?.vintage ? String(p.vintage) : ''],
    [tr('ABV', '도수'), p?.abv != null && p.abvEstimated ? tr(`~${p.abv}% (estimated)`, `약 ${p.abv}% (추정)`) : ''],
  ];
  const rows = facts.filter(([, v]) => v);
  const text = about || (PRODUCT_DESCRIPTION_ENABLED ? shown(p?.description) : '');
  const from = about ? source : p?.source;
  return (
    <>
      {rows.length > 0 && (
        <>
          <SectionHeader title={tr('Details', '기본 정보')} />
          <Card>
            {rows.map(([k, v], i) => (
              <View key={k}>
                {i > 0 && <Divider />}
                <View style={{ flexDirection: 'row', gap: 16, paddingVertical: 12, paddingHorizontal: 16 }}>
                  <T style={{ width: 64, fontSize: 13.5, lineHeight: 20, color: C.muted }}>{k}</T>
                  <T style={{ flex: 1, fontSize: 13.5, lineHeight: 20, textAlign: 'right' }}>{v}</T>
                </View>
              </View>
            ))}
          </Card>
        </>
      )}
      {!!text && (
        <>
          <SectionHeader title={tr('About', '소개')} />
          <T style={{ fontSize: 15, lineHeight: 23, color: ink(82) }}>{text}</T>
          {!!from && <T style={{ fontSize: 12, color: ink(45), marginTop: 10 }}>{tr('Source · ', '출처 · ') + from}</T>}
        </>
      )}
    </>
  );
}

// 향미 한 줄 — 금색 막대(평균 또는 내 평가)와 흰 눈금(내 평가). 오른쪽은 세기 표현(리뷰 시트와 같은 말). 막대가 차오른 다음에 눈금이 떠오른다.
function FlavorRow({ ax, fill, tick, wordOf }: { ax: FlavorAxis; fill: number | null; tick: number | null; wordOf: number }) {
  const pct = (v: number) => `${Math.max(0, Math.min(10, v)) * 10}%` as const;
  const word = intensityWord(ax, Math.round(wordOf));
  const a11y = [
    fill != null && tick != null ? tr(`average ${fill.toFixed(1)}`, `평균 ${fill.toFixed(1)}`) : '',
    fill != null && tick == null ? fill.toFixed(1) : '',
    tick != null ? tr(`you ${tick}`, `내 평가 ${tick}`) : '',
  ].filter(Boolean).join(', ');
  return (
    <View accessible accessibilityLabel={`${AXIS_INFO[ax].label}, ${word}, ${a11y}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <T style={{ width: 96, fontSize: 13, color: ink(82) }} numberOfLines={1}>{AXIS_INFO[ax].label}</T>
      <View style={{ flex: 1, height: 12, justifyContent: 'center' }}>
        <ProgressBar pct={(fill ?? 0) * 10} height={6} style={{ backgroundColor: ink(10) }}>
          <LinearGradient colors={[C.goldSoft, C.gold]} locations={[Math.max(0, Math.min(0.99, 1 - (fill ?? 0) / 10)), 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} />
        </ProgressBar>
        {tick != null && (
          <Reveal dy={0} delay={fill != null ? 620 : 140} style={{ position: 'absolute', left: pct(tick), marginLeft: -1.5, top: 0, width: 3, height: 12, borderRadius: 1.5, backgroundColor: C.accent }}>{null}</Reveal>
        )}
      </View>
      <T numberOfLines={1} style={{ width: 70, textAlign: 'right', fontSize: 12, color: C.gold }}>{word}</T>
    </View>
  );
}

// ── 향미: 리뷰 평균(0~10)이 있으면 강한 순 막대 + 내 평가 눈금, 평균이 없고 내 평가만 있으면 내 평가 막대,
//    둘 다 없으면 앱의 육각 그래프. 평균과 그래프가 둘 다 있으면 그래프는 펼쳤을 때 보인다 ──
export function FlavorSection({ remote, requested, radar, notes, mine = null }: {
  remote: Answer<ProductFlavor>; requested: boolean; radar: number[] | null; notes: string[]; mine?: FlavorScores | null;
}) {
  const [open, setOpen] = useState(false);
  const f = remote.data;
  // 불러오는 동안 육각 그래프를 먼저 띄우면 막대로 바뀌면서 화면이 튄다
  const pending = requested && !f && remote.error == null;
  const avg = new Map<FlavorAxis, number>();
  for (const a of f?.axes ?? []) if (a.average != null) avg.set(a.axis, a.average);
  const myAxes = mine ? FLAVOR_AXES.filter((ax) => mine[ax] != null) : [];
  const hasAvg = avg.size > 0;
  // 줄 순서: 평균이 있으면 평균 강한 순, 평균 없는 내 평가 항목은 그 뒤. 평균이 없으면 내 평가 강한 순.
  const rows: { ax: FlavorAxis; fill: number | null; tick: number | null; wordOf: number }[] = hasAvg
    ? [
      ...[...avg.entries()].sort((x, y) => y[1] - x[1]).map(([ax, v]) => ({ ax, fill: v, tick: mine?.[ax] ?? null, wordOf: v })),
      ...myAxes.filter((ax) => !avg.has(ax)).map((ax) => ({ ax, fill: null, tick: mine![ax] as number, wordOf: mine![ax] as number })),
    ]
    : myAxes.map((ax) => ({ ax, fill: mine![ax] as number, tick: null, wordOf: mine![ax] as number })).sort((x, y) => (y.fill as number) - (x.fill as number));
  if (!pending && !rows.length && !radar && !notes.length) return null;
  const more = rows.length > TOP_AXES || (rows.length > 0 && !!radar);
  const basis = !f ? '' : [
    f.userReviewCount ? tr(`${f.userReviewCount} review${f.userReviewCount === 1 ? '' : 's'}`, `리뷰 ${f.userReviewCount}개`) : '',
    f.includesAi && f.aiCount ? tr('AI tasting notes', 'AI 테이스팅 노트') : '',
  ].filter(Boolean).join(' + ');
  const showsMine = hasAvg && myAxes.length > 0;
  return (
    <View>
      <SectionHeader
        title={tr('Flavor', '향미')}
        right={more ? (open ? tr('Show less', '접기') : tr('Show all', '전체 보기')) : undefined}
        onRight={more ? () => { smoothNext(); setOpen((v) => !v); } : undefined}
      />
      {notes.length > 0 && (
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
          {notes.map((n) => <Tag key={n} kind="neutral">{n}</Tag>)}
        </View>
      )}
      {pending && <T style={{ fontSize: 13, color: C.muted }}>{tr('Loading flavor…', '향미 불러오는 중…')}</T>}
      {rows.length > 0 && (
        <>
          <View style={{ gap: 10 }}>
            {(open ? rows : rows.slice(0, TOP_AXES)).map((r) => <FlavorRow key={r.ax} {...r} />)}
          </View>
          {/* 범례 — 금색 막대가 무엇이고 흰 눈금이 무엇인지 */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 4, marginTop: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 14, height: 6, borderRadius: 3, backgroundColor: C.gold }} />
              <T style={{ fontSize: 12, color: C.muted }}>
                {hasAvg ? (basis ? tr(`Average of ${basis}`, `${basis} 평균`) : tr('Average', '평균')) : tr('My rating', '내 평가')}
              </T>
            </View>
            {showsMine && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 3, height: 12, borderRadius: 1.5, backgroundColor: C.accent }} />
                <T style={{ fontSize: 12, color: C.muted }}>{tr('My rating', '내 평가')}</T>
              </View>
            )}
          </View>
          {hasAvg && f?.insufficient && (
            <T style={{ fontSize: 12, lineHeight: 18, color: C.muted, marginTop: 4 }}>
              {tr(`May change until ${f.minUserReviews || 3} reviews`, `리뷰 ${f.minUserReviews || 3}개 전까지는 바뀔 수 있어요`)}
            </T>
          )}
        </>
      )}
      {radar && !pending && (open || !rows.length) && (
        <Card style={{ marginTop: rows.length ? 14 : 0, alignItems: 'center', paddingVertical: 16 }}>
          <RadarChart values={radar} />
        </Card>
      )}
    </View>
  );
}

// 추천 이유 — 공통으로 강한 축 이름
function reasonText(r: Recommendations['items'][number]): string {
  const names = r.reasons.slice(0, 3).map((x) => AXIS_INFO[x.axis].label.toLowerCase());
  return names.length ? tr(`Similar ${names.join(', ')}`, `비슷한 ${names.join(', ')}`) : tr(`${r.commonAxes} flavor notes in common`, `공통 향미 ${r.commonAxes}개`);
}

export interface Neighbor { id: string; names: Names; sub: string; cat: Cat; cross: boolean }

// ── 비슷한 바틀: 가로로 넘겨 보는 카드(사진 또는 주종 병 그림). 서버 추천(개인화 아님)이 없으면 앱이 고른 바틀 ──
// neighborsTitle: 앱이 고른 바틀이 같은 스타일이 아닐 때 쓰는 제목(예: '다른 맥주')
export function SimilarBottles({ remote, neighbors, neighborsTitle, onOpen, onOpenLocal }: {
  remote: Answer<Recommendations>; neighbors: Neighbor[]; neighborsTitle?: string; onOpen: (p: ProductRef) => void; onOpenLocal: (id: string) => void;
}) {
  const recs = remote.data?.items ?? [];
  const rows = recs.length
    ? recs.map((it) => {
      const local = BU.resolve(it.product.id);
      const cat = local?.cat || catOf(it.product.category);
      return {
        id: it.product.id, names: local?.names ?? it.product.names, cat, cross: it.crossCategory, uri: it.product.imageUrl,
        sub: [cat ? BU.cats[cat].ko : '', reasonText(it)].filter(Boolean).join(' · '),
        right: Math.round(it.similarity * 100) + '%', go: () => onOpen(it.product),
      };
    })
    : neighbors.map((n) => ({ ...n, uri: null as string | null, right: '', go: () => onOpenLocal(n.id) }));
  if (!rows.length) return null;
  return (
    <View>
      <SectionHeader title={(!recs.length && neighborsTitle) || tr('Similar bottles', '비슷한 바틀')} />
      {/* 화면 양옆 여백(22)까지 넘겨 보이게 바깥으로 넓힌다 */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -22 }} contentContainerStyle={{ paddingHorizontal: 22, gap: 10 }}>
        {rows.map((r) => (
          <Press
            key={r.id}
            accessibilityRole="button"
            accessibilityLabel={[displayName(r.names), r.sub, r.cross ? tr('different category', '다른 주종') : '', r.right].filter(Boolean).join(', ')}
            onPress={r.go}
            style={{ width: 136, padding: 10, borderRadius: 18, backgroundColor: C.card }}
          >
            <View>
              <BottleThumb cat={r.cat} uri={r.uri} name={displayName(r.names)} height={96} />
              {!!r.right && (
                <View style={{ position: 'absolute', top: 6, right: 6, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, backgroundColor: 'rgba(9,10,15,0.7)' }}>
                  <T style={{ fontSize: 10.5, color: ink(85) }}>{r.right}</T>
                </View>
              )}
            </View>
            <BottleName of={r.names} numberOfLines={2} style={{ fontSize: 13.5, lineHeight: 18, marginTop: 8 }} />
            <T numberOfLines={1} style={{ fontSize: 11.5, color: C.muted, marginTop: 2 }}>{r.sub}</T>
            {r.cross && <T sb style={{ fontSize: 11, color: C.accent2_700, marginTop: 4 }}>{tr('Different category', '다른 주종')}</T>}
          </Press>
        ))}
      </ScrollView>
    </View>
  );
}
