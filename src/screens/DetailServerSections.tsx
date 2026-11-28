// 상세 화면의 서버 섹션 — 상품 정보(GET /v1/products/{id}), 향미 평균(…/flavor), 비슷한 바틀(…/recommendations).
// 모두 로그인 없이 된다. 서버 상품이 아니거나 실패하면 조용히 숨긴다(상세의 나머지는 앱 데이터로 그대로).
// 서버 한국어 문구는 쓰지 않는다 — 축은 AXIS_INFO 영어 이름, 주종은 앱 표기.
import React, { useEffect, useState } from 'react';
import { Image, Platform, Pressable, View } from 'react-native';
import { BU, Cat } from '../data/bottles';
import { C, ink } from '../theme/tokens';
import { T, Tag } from '../components/ui';
import { AXIS_INFO } from '../reviews/axes';
import { ProductDetail, ProductFlavor, ProductRef, Recommendations } from '../catalog/api';
import type { Remote } from '../lib/useRemote';

const HANGUL = /[가-힣]/;
const CAT_KEY: Record<string, Cat> = { 위스키: 'whisky', 증류주: 'whisky', 와인: 'wine', 맥주: 'beer', 사케: 'sake' };
export const catOf = (category: string): Cat | null => CAT_KEY[category.trim()] ?? null;

function Label({ children, top = 28 }: { children: string; top?: number }) {
  return <T style={{ marginTop: top, fontSize: 10, letterSpacing: 10 * 0.11, textTransform: 'uppercase', color: ink(55) }}>{children}</T>;
}

// 상품 사진 — 이미지 호스트가 다른 사이트 Referer 를 막는 경우가 있어(hotlink 403) 웹은 no-referrer <img> 로 그린다.
// (react-native-web Image 는 referrerPolicy 를 지원하지 않음. 네이티브는 Referer 를 보내지 않는다.) 실패하면 숨긴다.
const IMG: { width: number; height: number; borderRadius: number } = { width: 72, height: 108, borderRadius: 2 };
function ProductPhoto({ uri, alt, onError }: { uri: string; alt: string; onError: () => void }) {
  if (Platform.OS === 'web') {
    return React.createElement('img', {
      src: uri, alt, referrerPolicy: 'no-referrer', onError,
      style: { ...IMG, objectFit: 'contain', backgroundColor: C.card, flexShrink: 0 },
    });
  }
  return <Image source={{ uri }} resizeMode="contain" accessibilityLabel={alt} onError={onError} style={{ ...IMG, backgroundColor: C.card }} />;
}

// ── 상품 정보: 사진 · 스타일 · 원산지 · 소개 · 출처 (앱 데이터에 없는 것만) ──
export function ProductInfo({ remote, hasOrigin, hasAbout }: { remote: Remote<ProductDetail>; hasOrigin: boolean; hasAbout: boolean }) {
  const [imgFailed, setImgFailed] = useState(false);
  const p = remote.data;
  useEffect(() => { setImgFailed(false); }, [p?.imageUrl]);
  if (!p) return null;
  const photo = p.imageUrl && !imgFailed ? p.imageUrl : null;
  const style = p.style && !HANGUL.test(p.style) ? p.style : '';
  const region = p.origin.region && !HANGUL.test(p.origin.region) ? p.origin.region : '';
  const origin = [p.origin.nameEn, region].filter(Boolean).join(' · ');
  const about = p.description && !HANGUL.test(p.description) ? p.description : '';
  const facts = [style, p.vintage ? `Vintage ${p.vintage}` : '', p.abv != null && p.abvEstimated ? `~${p.abv}% vol (estimated)` : ''].filter(Boolean).join(' · ');
  if (!photo && !facts && (hasOrigin || !origin) && (hasAbout || !about)) return null;
  return (
    <View>
      {(!!photo || !!facts) && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 16 }}>
          {!!photo && <ProductPhoto uri={photo} alt={p.name} onError={() => setImgFailed(true)} />}
          {!!facts && <T style={{ flex: 1, fontSize: 12, color: ink(70), lineHeight: 18 }}>{facts}</T>}
        </View>
      )}
      {!hasOrigin && !!origin && (
        <>
          <Label top={14}>Origin</Label>
          <T style={{ fontSize: 13, marginTop: 5, color: ink(82) }}>{origin}</T>
        </>
      )}
      {!hasAbout && !!about && (
        <>
          <Label top={22}>About</Label>
          <T style={{ fontSize: 13, lineHeight: 13 * 1.65, marginTop: 8, color: ink(82) }}>{about}</T>
          {!!p.source && <T style={{ fontSize: 10, letterSpacing: 0.4, color: ink(45), marginTop: 14 }}>{'Source · ' + p.source}</T>}
        </>
      )}
    </View>
  );
}

// ── 향미 평균: 축별 평균(0~10) 막대 ──
export function CommunityFlavor({ remote }: { remote: Remote<ProductFlavor> }) {
  const f = remote.data;
  if (!f) return null;
  const axes = f.axes.filter((a) => a.average != null).sort((a, b) => (b.average as number) - (a.average as number));
  if (!axes.length) return null;
  const basis = [
    f.userReviewCount ? `${f.userReviewCount} review${f.userReviewCount === 1 ? '' : 's'}` : '',
    f.includesAi && f.aiCount ? 'AI tasting notes' : '',
  ].filter(Boolean).join(' + ');
  return (
    <View>
      <Label>Flavor from reviews</Label>
      <T style={{ fontSize: 11, color: ink(55), marginTop: 4 }}>
        {(basis ? `Average of ${basis}` : 'Average flavor') + ' · 0–10'}
      </T>
      {f.insufficient && (
        <T style={{ fontSize: 11, color: C.accent2_700, marginTop: 4, lineHeight: 16 }}>
          {`Few reviews so far (needs ${f.minUserReviews || 3}) — these averages may still change.`}
        </T>
      )}
      <View style={{ marginTop: 8, gap: 7 }}>
        {axes.map((a) => (
          <View key={a.axis} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <T style={{ width: 112, fontSize: 11.5, color: ink(75) }} numberOfLines={1}>{AXIS_INFO[a.axis].label}</T>
            <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: ink(10), overflow: 'hidden' }}>
              <View style={{ width: `${Math.max(0, Math.min(10, a.average as number)) * 10}%`, height: 6, backgroundColor: C.accent }} />
            </View>
            <T style={{ width: 30, textAlign: 'right', fontSize: 11, color: ink(60) }}>{(a.average as number).toFixed(1)}</T>
          </View>
        ))}
      </View>
    </View>
  );
}

// 추천 이유 — 공통으로 강한 축 이름(영어)
function reasonText(r: Recommendations['items'][number]): string {
  const names = r.reasons.slice(0, 3).map((x) => AXIS_INFO[x.axis].label.toLowerCase());
  return names.length ? `Similar ${names.join(', ')}` : `${r.commonAxes} flavor notes in common`;
}

// ── 비슷한 바틀: 서버 추천(개인화 아님). 항목이 없으면 null → 상세는 앱 계산 이웃으로 폴백 ──
export function SimilarBottles({ remote, onOpen }: { remote: Remote<Recommendations>; onOpen: (p: ProductRef) => void }) {
  const rec = remote.data;
  if (!rec || !rec.items.length) return null;
  return (
    <View>
      <Label>Similar bottles — by flavor reviews</Label>
      <View style={{ marginTop: 4 }}>
        {rec.items.map((it) => {
          const local = BU.resolve(it.product.id);
          const cat = local?.cat || catOf(it.product.category);
          return (
            <Pressable
              key={it.product.id}
              onPress={() => onOpen(it.product)}
              style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: ink(8) }, pressed && { opacity: 0.55 }]}
            >
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: cat ? BU.cats[cat].color : ink(30) }} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T sb style={{ fontSize: 13.5 }} numberOfLines={1}>{local?.ko || it.product.name}</T>
                <T style={{ fontSize: 10.5, color: ink(55) }} numberOfLines={1}>
                  {[cat ? BU.cats[cat].ko : '', reasonText(it)].filter(Boolean).join(' · ')}
                </T>
              </View>
              {it.crossCategory && (
                <Tag kind="accent2" style={{ flexShrink: 0 }}>
                  <T sb style={{ fontSize: 10, letterSpacing: 0.3, color: C.accent2_800 }}>Cross-category</T>
                </Tag>
              )}
              <T style={{ fontSize: 11, color: ink(55), flexShrink: 0 }}>{Math.round(it.similarity * 100) + '%'}</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
