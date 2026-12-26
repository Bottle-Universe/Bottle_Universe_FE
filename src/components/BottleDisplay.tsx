import React, { useEffect, useId, useRef, useState } from 'react';
import { Image, LayoutAnimation, Platform, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { BU, subtitleOf, type Bottle } from '../data/bottles';
import { originalName } from '../data/names';
import { countryName } from '../data/dogam';
import { C, CAT_INK, paper, type as typography } from '../theme/tokens';
import { T } from './ui';
import { motionReduced } from './Motion';
import { tr } from '../i18n';
import { dedupeParts } from '../lib/detailText';

const shape = {
  whisky: 'M-12 23V61Q-12 69 -32 76Q-41 79 -41 91V195Q-41 204 -32 204H32Q41 204 41 195V91Q41 79 32 76Q12 69 12 61V23Z',
  wine: 'M-10 21V71C-10 92 -32 92 -32 115V199Q-32 205 -26 205H26Q32 205 32 199V115C32 92 10 92 10 71V21Z',
  beer: 'M-12 24C-13 108 -36 69 -36 126V196Q-36 205 -25 205H25Q36 205 36 196V126C36 69 13 108 12 24Z',
  sake: 'M-12 24V60C-12 82 -42 86 -39 128L-34 194Q-34 204 -24 204H24Q34 204 34 194L39 128C42 86 12 82 12 60V24Z',
};

// SVG 그라데이션 id — 웹은 문서 전체에서 id 를 공유하므로 그림마다 따로 둬야 색이 섞이지 않는다
function useArtId(): string {
  return 'a' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
}

// 주종 병 그림(장식). 다른 상품의 라벨로 대신하지 않는다.
function BottleArt({ cat, tint, id }: { cat: Bottle['cat']; tint: string; id: string }) {
  return (
    <G x={180}>
      <Path d={shape[cat]} fill={`url(#${id}glass)`} stroke={tint} strokeOpacity={0.8} />
      <Rect x={-14} y={16} width={28} height={19} rx={3} fill={C.night} stroke={tint} />
      <Path d="M-13 29H13 M-13 32H13" stroke={tint} />
      <Rect x={-27} y={112} width={54} height={65} rx={4} fill={C.night} stroke={tint} />
      <Circle cx={0} cy={141} r={17} fill="none" stroke={tint} strokeOpacity={0.48} />
      <Path d="M0 128 Q2 139 13 141 Q2 143 0 154 Q-2 143 -13 141 Q-2 139 0 128 M-13 164H13V165H-13Z" fill={tint} />
    </G>
  );
}

function ArtDefs({ tint, id }: { tint: string; id: string }) {
  return (
    <Defs>
      <RadialGradient id={`${id}aura`}>
        <Stop offset="0" stopColor={tint} stopOpacity={0.35} />
        <Stop offset="1" stopColor={tint} stopOpacity={0} />
      </RadialGradient>
      <LinearGradient id={`${id}glass`} x1="0%" x2="100%" y1="0%" y2="0%">
        {['#090b16', tint, '#171628', tint, '#181524', '#080b18'].map((color, i) =>
          <Stop key={i} offset={[0, 0.08, 0.17, 0.73, 0.94, 1][i]} stopColor={color} stopOpacity={i === 3 ? 0.38 : 0.94} />)}
      </LinearGradient>
    </Defs>
  );
}

// 큰 전시 — 상품 사진이 있을 때(또는 사진을 불러오는 중일 때). 사진이 뜨기 전까지는 병 그림을 보여 준다.
function Exhibit({ bottle, uri, tint, onFail }: { bottle: Bottle; uri: string | null; tint: string; onFail: () => void }) {
  const [loaded, setLoaded] = useState(false);
  const id = useArtId();
  // 상품 사진은 대부분 정사각이라 세로로 긴 틀에 넣으면 병이 작아진다 — 정사각 틀로 키운다
  const frame = { width: 192, height: 192 };
  return (
    <View style={{ height: 228, justifyContent: 'center', alignItems: 'center', backgroundColor: C.night, borderRadius: 22, overflow: 'hidden' }}>
      <Svg style={{ position: 'absolute' }} width="100%" height="100%" viewBox="0 0 360 228">
        <ArtDefs tint={tint} id={id} />
        <Circle cx={180} cy={116} r={154} fill={`url(#${id}aura)`} />
        {/* 궤도 타원·점 장식은 화면 뒤 별 배경과 겹쳐 복잡해서 옅은 빛만 남긴다 */}
        <Ellipse cx={180} cy={204} rx={88} ry={12} fill={`url(#${id}aura)`} />
        {(!uri || !loaded) && <BottleArt cat={bottle.cat} tint={tint} id={id} />}
      </Svg>
      {!!uri && <View style={{ opacity: loaded ? 1 : 0, width: 208, height: 208, borderRadius: 22, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        {Platform.OS === 'web'
        ? React.createElement('img', { src: uri, alt: bottle.ko, referrerPolicy: 'no-referrer', onLoad: () => setLoaded(true), onError: onFail, style: { ...frame, position: 'relative', objectFit: 'contain' } })
        : <Image source={{ uri }} resizeMode="contain" accessibilityLabel={bottle.ko} onLoad={() => setLoaded(true)} onError={onFail} style={frame} />}
        {/* 어두운 화면에서 흰 바탕이 눈부시지 않게 옅게 덮는다 */}
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: paper(6) }} />
      </View>}
    </View>
  );
}

// 작은 병 그림 — 사진이 없을 때. 빈 그림이 첫 화면을 차지하지 않게 옆에 이름을 둔다.
function SmallArt({ cat, tint }: { cat: Bottle['cat']; tint: string }) {
  const id = useArtId();
  return (
    <View style={{ width: 84, height: 112, borderRadius: 18, backgroundColor: C.night, overflow: 'hidden' }}>
      <Svg width="100%" height="100%" viewBox="110 4 140 220">
        <ArtDefs tint={tint} id={id} />
        <Circle cx={180} cy={120} r={90} fill={`url(#${id}aura)`} />
        <BottleArt cat={cat} tint={tint} id={id} />
      </Svg>
    </View>
  );
}

export default function BottleDisplay({ bottle: b, uri, masked, pending = false, note, onCountry }: {
  bottle: Bottle;
  uri?: string | null;
  masked: boolean;
  /** 서버 상품 정보(사진 주소)를 아직 불러오는 중 — 그동안은 큰 틀을 유지해 사진이 오면 제자리에 뜨게 한다 */
  pending?: boolean;
  /** 이름 아래 한 줄(예: '✦ 2026년 12월 12일 시음') */
  note?: string;
  /** 윗줄 나라 이름을 누르면 — 지구본으로 */
  onCountry?: () => void;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [uri]);
  const tint = masked ? C.muted : CAT_INK[b.cat];
  const photo = !masked && !!uri && !failed ? uri : null;
  const big = !!photo || (pending && !masked);
  // 큰 틀 ↔ 작은 그림이 바뀔 때(사진 없음 확인, 사진 실패) 아래 내용이 튀지 않고 따라 올라오게
  const wasBig = useRef(big);
  if (wasBig.current !== big) {
    wasBig.current = big;
    if (!motionReduced()) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
  }

  const catName = BU.cats[b.cat].ko;
  // 부제 — 주종은 윗줄에 있으니 빼고 스타일만. 서버 주종 원문(en 자리에 들어옴, 예: "사케")이 주종과 같으면 겹치므로 뺀다.
  // "잉글리시 스타우트 · 스타우트"처럼 다른 칸에 들어 있는 말도 뺀다. 시음 표시는 note 가 맡는다.
  // 서버 부제 원문(en 자리)은 "잉글리시 스타우트 · 스타우트 · 배럴 숙성"처럼 여러 칸이 이어져 오므로 칸으로 나눠 정리한다.
  const sub = dedupeParts([...subtitleOf(b).split(' · '), ...b.subKo.split(' · ')]).filter((v) => v !== catName);
  const country = b.country ? countryName(b.country) : '';
  const align = big ? 'center' : 'left';
  const meta = (
    <T sb style={{ ...typography.sub, color: CAT_INK[b.cat], textAlign: align }}>
      {catName}
      {!!country && '  ·  '}
      {!!country && (onCountry && !masked
        // 밑줄 = 누를 수 있다는 표시(구분점 옆에 › 를 붙이면 '일본 › ·'처럼 어수선해진다)
        ? <T sb onPress={onCountry} accessibilityRole="link" accessibilityHint={tr('Opens the globe', '지구본에서 보기')} style={{ ...typography.sub, color: CAT_INK[b.cat], textDecorationLine: 'underline' }}>{country}</T>
        : country)}
      {b.abv > 0 && `  ·  ${b.abv}% vol`}
    </T>
  );
  const name = (
    <T sb accessibilityRole="header" style={big ? { ...typography.title, textAlign: 'center' } : { fontSize: 24, lineHeight: 30, letterSpacing: -0.6 }}>
      {masked ? '???' : b.ko}
    </T>
  );
  // 라벨의 원래 이름 — 큰 이름과 다를 때만("닷사이" 아래 "獺祭")
  const orig = masked ? '' : originalName(b.names);
  const origLine = orig ? <T style={{ ...typography.body, color: C.muted, textAlign: align }}>{orig}</T> : null;
  const subLine = !masked && sub.length > 0
    ? <T style={{ ...typography.sub, color: C.muted, textAlign: align }}>{sub.join(' · ')}</T>
    : null;
  const noteLine = note ? <T style={{ fontSize: 14, color: C.muted, textAlign: align }}>{note}</T> : null;

  if (big) {
    return (
      <View style={{ gap: 8, marginTop: 8 }}>
        <Exhibit key={photo || b.id} bottle={b} uri={photo} tint={tint} onFail={() => setFailed(true)} />
        <View style={{ marginTop: 10 }}>{meta}</View>
        {name}
        {origLine && <View style={{ marginTop: -4 }}>{origLine}</View>}
        {subLine}
        {noteLine && <View style={{ marginTop: -2 }}>{noteLine}</View>}
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 8 }}>
      <SmallArt cat={b.cat} tint={tint} />
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        {meta}
        {name}
        {origLine}
        {subLine}
        {noteLine}
      </View>
    </View>
  );
}

// 작은 썸네일 — 비슷한 바틀 카드 등. 사진이 있으면 사진, 없거나 실패하면 주종 병 그림(주종을 모르면 위스키 모양을 흐리게).
export function BottleThumb({ cat, uri, name, height }: { cat: Bottle['cat'] | null; uri?: string | null; name: string; height: number }) {
  const [failed, setFailed] = useState(false);
  const id = useArtId();
  const tint = cat ? CAT_INK[cat] : C.muted;
  const photo = uri && !failed ? uri : null;
  if (photo) {
    const img = { width: '100%', height: '100%' } as const;
    return (
      <View style={{ height, borderRadius: 12, backgroundColor: '#fff', overflow: 'hidden' }}>
        {Platform.OS === 'web'
          ? React.createElement('img', { src: photo, alt: name, referrerPolicy: 'no-referrer', onError: () => setFailed(true), style: { ...img, objectFit: 'contain' } })
          : <Image source={{ uri: photo }} resizeMode="contain" accessibilityIgnoresInvertColors onError={() => setFailed(true)} style={img} />}
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: paper(6) }} />
      </View>
    );
  }
  return (
    <View style={{ height, borderRadius: 12, backgroundColor: C.night, overflow: 'hidden' }}>
      <Svg width="100%" height="100%" viewBox="90 4 180 220">
        <ArtDefs tint={tint} id={id} />
        <Circle cx={180} cy={120} r={90} fill={`url(#${id}aura)`} />
        <BottleArt cat={cat ?? 'whisky'} tint={tint} id={id} />
      </Svg>
    </View>
  );
}
