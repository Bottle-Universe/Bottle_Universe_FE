// 상세 화면의 서버 섹션 — 상품 정보(GET /v1/products/{id}), 향미 평균(…/flavor), 비슷한 바틀(…/recommendations).
// 모두 로그인 없이 된다. 서버 상품이 아니거나 실패하면 앱이 가진 데이터만 보여 준다.
// 서버 한국어 문구는 쓰지 않는다 — 축은 AXIS_INFO 영어 이름, 주종은 앱 표기.
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { BU, Cat } from '../data/bottles';
import { C, ink } from '../theme/tokens';
import RadarChart from '../components/RadarChart';
import { Card, Divider, SectionHeader, T, Tag } from '../components/ui';
import { AXIS_INFO } from '../reviews/axes';
import { ProductDetail, ProductFlavor, ProductRef, Recommendations } from '../catalog/api';
import type { Remote } from '../lib/useRemote';
import { getLang, tr } from '../i18n';
import { countryName } from '../data/dogam';
import { PRODUCT_DESCRIPTION_ENABLED } from '../auth/features';

const HANGUL = /[가-힣]/;
// 서버 문구 — 한국어 화면에서는 그대로, 영어 화면에서는 한국어 원문을 숨긴다
const shown = (v: string | null | undefined): string => (v && (getLang() === 'ko' || !HANGUL.test(v)) ? v : '');
const CAT_KEY: Record<string, Cat> = { 위스키: 'whisky', 증류주: 'whisky', 와인: 'wine', 맥주: 'beer', 사케: 'sake' };
export const catOf = (category: string): Cat | null => CAT_KEY[category.trim()] ?? null;

// 처음에 보여 줄 개수 — 나머지는 섹션 제목 옆 버튼으로 펼친다
const TOP_AXES = 5;
const TOP_SIMILAR = 3;

// ── 기본 정보: 원산지·지역·스타일·빈티지를 표 하나로 + 소개. 앱 데이터를 먼저 쓰고 없는 값만 서버 값으로 채운다 ──
export function ProductInfo({ remote, country = '', region = '', about = '', source = '' }: {
  remote: Remote<ProductDetail>; country?: string; region?: string; about?: string; source?: string;
}) {
  const p = remote.data;
  const serverCtry = !p ? '' : getLang() === 'ko' ? (p.origin.iso ? countryName(p.origin.iso) : '') || p.origin.country || p.origin.nameEn : p.origin.nameEn;
  const ctry = country || serverCtry;
  // 원산지와 지역은 한 줄로 — "일본 · 후쿠이현"
  const origin = [ctry, region || shown(p?.origin.region)].filter(Boolean).join(' · ');
  const facts: [string, string][] = [
    [tr('Origin', '원산지'), origin],
    [tr('Style', '스타일'), shown(p?.style)],
    [tr('Vintage', '빈티지'), p?.vintage ? String(p.vintage) : ''],
    [tr('ABV', '도수'), p?.abv != null && p.abvEstimated ? tr(`~${p.abv}% (estimated)`, `약 ${p.abv}% (추정)`) : ''],
  ];
  const rows = facts.filter(([, v]) => v);
  // 앱이 이미 아는 나라 하나뿐이면 위쪽 바틀 정보와 같은 내용이라 표를 만들지 않는다
  const hasTable = rows.length > 1 || (rows.length === 1 && rows[0][1] !== country);
  const text = about || (PRODUCT_DESCRIPTION_ENABLED ? shown(p?.description) : '');
  const from = about ? source : p?.source;
  return (
    <>
      {hasTable && (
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

// ── 향미: 서버 평균(0~10)이 있으면 강한 순 막대, 없으면 앱의 육각 그래프. 둘 다 있으면 그래프는 펼쳤을 때 보인다 ──
export function FlavorSection({ remote, requested, radar, notes }: {
  remote: Remote<ProductFlavor>; requested: boolean; radar: number[] | null; notes: string[];
}) {
  const [open, setOpen] = useState(false);
  const f = remote.data;
  // 불러오는 동안 육각 그래프를 먼저 띄우면 막대로 바뀌면서 화면이 튄다
  const pending = requested && !f && remote.error == null;
  const axes = (f?.axes ?? []).filter((a) => a.average != null).sort((a, b) => (b.average as number) - (a.average as number));
  if (!pending && !axes.length && !radar && !notes.length) return null;
  const more = axes.length > TOP_AXES || (axes.length > 0 && !!radar);
  const basis = !f ? '' : [
    f.userReviewCount ? tr(`${f.userReviewCount} review${f.userReviewCount === 1 ? '' : 's'}`, `리뷰 ${f.userReviewCount}개`) : '',
    f.includesAi && f.aiCount ? tr('AI tasting notes', 'AI 테이스팅 노트') : '',
  ].filter(Boolean).join(' + ');
  return (
    <View>
      <SectionHeader
        title={tr('Flavor', '향미')}
        right={more ? (open ? tr('Show less', '접기') : tr('Show all', '전체 보기')) : undefined}
        onRight={more ? () => setOpen((v) => !v) : undefined}
      />
      {notes.length > 0 && (
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
          {notes.map((n) => <Tag key={n} kind="neutral">{n}</Tag>)}
        </View>
      )}
      {pending && <T style={{ fontSize: 13, color: C.muted }}>{tr('Loading flavor…', '향미 불러오는 중…')}</T>}
      {axes.length > 0 && (
        <>
          <View style={{ gap: 10 }}>
            {(open ? axes : axes.slice(0, TOP_AXES)).map((a) => (
              <View key={a.axis} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <T style={{ width: 112, fontSize: 13, color: ink(82) }} numberOfLines={1}>{AXIS_INFO[a.axis].label}</T>
                <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: ink(10), overflow: 'hidden' }}>
                  <View style={{ width: `${Math.max(0, Math.min(10, a.average as number)) * 10}%`, height: 6, backgroundColor: C.accent }} />
                </View>
                <T style={{ width: 30, textAlign: 'right', fontSize: 12, color: C.muted, fontVariant: ['tabular-nums'] }}>{(a.average as number).toFixed(1)}</T>
              </View>
            ))}
          </View>
          <T style={{ fontSize: 12, lineHeight: 18, color: C.muted, marginTop: 10 }}>
            {(basis ? tr(`Average of ${basis}`, `${basis} 평균`) : tr('Average flavor', '평균 향미')) + ' · 0–10'}
            {f?.insufficient ? tr(` · may change until ${f.minUserReviews || 3} reviews`, ` · 리뷰 ${f.minUserReviews || 3}개 전까지는 바뀔 수 있어요`) : ''}
          </T>
        </>
      )}
      {radar && !pending && (open || !axes.length) && (
        <Card style={{ marginTop: axes.length ? 14 : 0, alignItems: 'center', paddingVertical: 16 }}>
          <RadarChart values={radar} />
        </Card>
      )}
    </View>
  );
}

// 추천 이유 — 공통으로 강한 축 이름(영어)
function reasonText(r: Recommendations['items'][number]): string {
  const names = r.reasons.slice(0, 3).map((x) => AXIS_INFO[x.axis].label.toLowerCase());
  return names.length ? tr(`Similar ${names.join(', ')}`, `비슷한 ${names.join(', ')}`) : tr(`${r.commonAxes} flavor notes in common`, `공통 향미 ${r.commonAxes}개`);
}

export interface Neighbor { id: string; name: string; sub: string; cat: Cat; cross: boolean }

// ── 비슷한 바틀: 서버 추천(개인화 아님). 없으면(실패·리뷰 부족) 앱이 계산한 향미 이웃을 보여 준다 ──
export function SimilarBottles({ remote, neighbors, onOpen, onOpenLocal }: {
  remote: Remote<Recommendations>; neighbors: Neighbor[]; onOpen: (p: ProductRef) => void; onOpenLocal: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const recs = remote.data?.items ?? [];
  const rows = recs.length
    ? recs.map((it) => {
      const local = BU.resolve(it.product.id);
      const cat = local?.cat || catOf(it.product.category);
      return {
        id: it.product.id, name: local?.ko || it.product.name, cat, cross: it.crossCategory,
        sub: [cat ? BU.cats[cat].ko : '', reasonText(it)].filter(Boolean).join(' · '),
        right: Math.round(it.similarity * 100) + '%', go: () => onOpen(it.product),
      };
    })
    : neighbors.map((n) => ({ ...n, right: '', go: () => onOpenLocal(n.id) }));
  if (!rows.length) return null;
  const more = rows.length > TOP_SIMILAR;
  return (
    <View>
      <SectionHeader
        title={tr('Similar bottles', '비슷한 바틀')}
        right={more ? (open ? tr('Show less', '접기') : tr('Show more', '더 보기')) : undefined}
        onRight={more ? () => setOpen((v) => !v) : undefined}
      />
      <Card>
        {(open ? rows : rows.slice(0, TOP_SIMILAR)).map((r, i) => (
          <View key={r.id}>
            {i > 0 && <Divider inset={36} />}
            <Pressable
              accessibilityRole="button"
              onPress={r.go}
              style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 16 }, pressed && { opacity: 0.55 }]}
            >
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: r.cat ? BU.cats[r.cat].color : ink(30) }} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T sb style={{ fontSize: 14 }} numberOfLines={1}>{r.name}</T>
                <T style={{ fontSize: 12, color: C.muted, marginTop: 1 }} numberOfLines={1}>{r.sub}</T>
              </View>
              {r.cross && (
                <Tag kind="accent2" style={{ flexShrink: 0 }}>
                  <T sb style={{ fontSize: 10, letterSpacing: 0.3, color: C.accent2_800 }}>{tr('Cross-category', '주종 경계')}</T>
                </Tag>
              )}
              {!!r.right && <T style={{ fontSize: 12, color: C.muted, flexShrink: 0 }}>{r.right}</T>}
            </Pressable>
          </View>
        ))}
      </Card>
    </View>
  );
}
