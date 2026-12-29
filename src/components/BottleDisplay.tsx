import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Animated, Image, Modal, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { BU, subtitleOf, type Bottle } from '../data/bottles';
import { isCutout } from '../catalog/cutout';
import { abvText } from '../data/abv';
import { originalName } from '../data/names';
import { countryName } from '../data/dogam';
import { C, CAT_INK, paper, type as typography } from '../theme/tokens';
import { Btn, T } from './ui';
import { Press, motionReduced } from './Motion';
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

// 병 뒤의 은은한 빛(glow)과 그 앞의 주종 병 그림(bottle). 배경을 없앤 사진은 병 그림만 빼고 같은 빛 앞에 놓는다
const OVER = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
function Backdrop({ cat, tint, box, glow = true, bottle = true }: { cat: Bottle['cat']; tint: string; box: string; glow?: boolean; bottle?: boolean }) {
  const id = useArtId();
  return (
    <Svg width="100%" height="100%" viewBox={box}>
      <ArtDefs tint={tint} id={id} />
      {glow && <Circle cx={180} cy={120} r={90} fill={`url(#${id}aura)`} />}
      {bottle && <BottleArt cat={cat} tint={tint} id={id} />}
    </Svg>
  );
}

// 상품 그림 — 사진이 있든 없든 같은 크기·같은 자리. 주종 병 그림을 깔아 두고, 사진이 다 풀리면 그 위로 떠오른다(이미 본 사진은 바로). 뜬 사진은 눌러서 크게 본다.
const ART = { width: 116, height: 148, borderRadius: 18 } as const;
const seen = new Set<string>(); // 한 번 다 풀어 본 사진 — 다시 볼 때는 바로 보여 준다
function ProductArt({ bottle, uri, tint, onFail }: { bottle: Bottle; uri: string | null; tint: string; onFail: () => void }) {
  const [shown, setShown] = useState<string | null>(null), [open, setOpen] = useState(false); // shown 은 다 풀린 사진
  const v = useMemo(() => new Animated.Value(uri && seen.has(uri) ? 1 : 0), [uri]);
  const cutout = !!uri && isCutout(uri), on = !!uri && shown === uri, art = { cat: bottle.cat, tint, box: '96 7 168 214' };
  const show = () => { seen.add(uri!); setShown(uri); Animated.timing(v, { toValue: 1, duration: motionReduced() ? 0 : 280, useNativeDriver: true }).start(); };
  const fill = { width: '100%', height: '100%' } as const;
  return (
    <>
      <Press disabled={!on} onPress={() => setOpen(true)} accessible={on} accessibilityRole="imagebutton" accessibilityLabel={on ? tr(`Photo of ${bottle.ko}, view larger`, `${bottle.ko} 사진 크게 보기`) : undefined}>
        <View style={{ ...ART, backgroundColor: C.night, overflow: 'hidden' }}>
          <Backdrop {...art} bottle={false} />
          {/* 배경을 없앤 사진은 뒤가 비쳐서, 사진이 떠오르는 만큼 병 그림이 물러난다 */}
          <Animated.View style={{ ...OVER, opacity: cutout ? v.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) : 1 }}><Backdrop {...art} glow={false} /></Animated.View>
          {!!uri && (
            <Animated.View key={uri} style={{ ...OVER, opacity: v, backgroundColor: cutout ? 'transparent' : '#fff' }}>
              {Platform.OS === 'web'
                ? React.createElement('img', { src: uri, alt: bottle.ko, referrerPolicy: 'no-referrer', onLoad: show, onError: onFail, style: { ...fill, objectFit: 'contain' } })
                : <Image source={{ uri }} resizeMode="contain" onLoad={show} onError={onFail} style={fill} />}
              {/* 어두운 화면에서 흰 바탕이 눈부시지 않게 옅게 덮는다 */}
              {!cutout && <View pointerEvents="none" style={{ ...OVER, backgroundColor: paper(6) }} />}
            </Animated.View>
          )}
        </View>
      </Press>
      {!!uri && <PhotoViewer visible={open} uri={uri} name={bottle.ko} onClose={() => setOpen(false)} />}
    </>
  );
}

// 사진 크게 보기 — 사진이나 바깥을 누르면 닫힌다. iOS 에서는 두 손가락으로 확대할 수 있다.
function PhotoViewer({ visible, uri, name, onClose }: { visible: boolean; uri: string; name: string; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  // 사진이 화면보다 넓지 않게, 세로로 긴 사진도 위아래 여백이 남게
  const box = { width: Math.min(width - 32, 520), height: Math.min(height * 0.68, 720) };
  return (
    <Modal visible={visible} transparent animationType={motionReduced() ? 'none' : 'fade'} onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: C.night }} accessibilityViewIsModal>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ width, minHeight: height, alignItems: 'center', justifyContent: 'center' }}
          maximumZoomScale={4}
          minimumZoomScale={1}
          centerContent
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
        >
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={tr('Close photo', '사진 닫기')} style={{ width, minHeight: height, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ ...box, borderRadius: 22, backgroundColor: isCutout(uri) ? 'transparent' : '#fff', overflow: 'hidden' }}>
              {Platform.OS === 'web'
                ? React.createElement('img', { src: uri, alt: name, referrerPolicy: 'no-referrer', style: { width: '100%', height: '100%', objectFit: 'contain' } })
                : <Image source={{ uri }} resizeMode="contain" accessibilityLabel={name} style={{ width: '100%', height: '100%' }} />}
            </View>
          </Pressable>
        </ScrollView>
        <Btn kind="ghost" label={tr('Close', '닫기')} onPress={onClose} style={{ position: 'absolute', top: 58, left: 17 }} />
      </View>
    </Modal>
  );
}

// 상세 화면 맨 위 — 왼쪽 그림, 오른쪽 이름. 사진이 있는 술과 없는 술의 배치가 같다.
export default function BottleDisplay({ bottle: b, uri, masked, note, onCountry }: {
  bottle: Bottle;
  uri?: string | null;
  masked: boolean;
  /** 이름 아래 한 줄(예: '✦ 2026년 12월 12일 시음') */
  note?: string;
  /** 윗줄 나라 이름을 누르면 — 지구본으로 */
  onCountry?: () => void;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [uri]);
  const tint = masked ? C.muted : CAT_INK[b.cat];
  const photo = !masked && !!uri && !failed ? uri : null;

  const catName = BU.cats[b.cat].ko;
  // 부제 — 주종은 윗줄에 있으니 빼고 스타일만. 서버 주종 원문(en 자리에 들어옴, 예: "사케")이 주종과 같으면 겹치므로 뺀다.
  // "잉글리시 스타우트 · 스타우트"처럼 다른 칸에 들어 있는 말도 뺀다. 시음 표시는 note 가 맡는다.
  // 서버 부제 원문(en 자리)은 "잉글리시 스타우트 · 스타우트 · 배럴 숙성"처럼 여러 칸이 이어져 오므로 칸으로 나눠 정리한다.
  const sub = dedupeParts([...subtitleOf(b).split(' · '), ...b.subKo.split(' · ')]).filter((v) => v !== catName);
  const country = b.country ? countryName(b.country) : '';
  const meta = (
    <T sb style={{ ...typography.sub, color: CAT_INK[b.cat] }}>
      {catName}
      {!!country && '  ·  '}
      {!!country && (onCountry && !masked
        // 밑줄 = 누를 수 있다는 표시(구분점 옆에 › 를 붙이면 '일본 › ·'처럼 어수선해진다)
        ? <T sb onPress={onCountry} accessibilityRole="link" accessibilityHint={tr('Opens the globe', '지구본에서 보기')} style={{ ...typography.sub, color: CAT_INK[b.cat], textDecorationLine: 'underline' }}>{country}</T>
        : country)}
      {!!abvText(b) && `  ·  ${abvText(b)} vol`}
    </T>
  );
  // 와인처럼 이름이 긴 술은 글자를 줄여 그림 옆에서 너무 많은 줄로 늘어나지 않게
  const nameSize = !masked && b.ko.length > 30 ? { fontSize: 20, lineHeight: 26, letterSpacing: -0.4 } : { fontSize: 24, lineHeight: 30, letterSpacing: -0.6 };
  // 라벨의 원래 이름 — 큰 이름과 다를 때만("닷사이" 아래 "獺祭")
  const orig = masked ? '' : originalName(b.names);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 8 }}>
      <ProductArt bottle={b} uri={photo} tint={tint} onFail={() => setFailed(true)} />
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        {meta}
        <T sb accessibilityRole="header" style={nameSize}>{masked ? '???' : b.ko}</T>
        {!!orig && <T style={{ ...typography.body, color: C.muted }}>{orig}</T>}
        {!masked && sub.length > 0 && <T style={{ ...typography.sub, color: C.muted }}>{sub.join(' · ')}</T>}
        {!!note && <T style={{ fontSize: 14, color: C.muted }}>{note}</T>}
      </View>
    </View>
  );
}

// 작은 썸네일 — 비슷한 바틀 카드 등. 사진이 있으면 사진, 없거나 실패하면 주종 병 그림(주종을 모르면 위스키 모양을 흐리게).
export function BottleThumb({ cat, uri, name, height }: { cat: Bottle['cat'] | null; uri?: string | null; name: string; height: number }) {
  const [failed, setFailed] = useState(false);
  const first = useRef(uri).current; // 처음에 사진이 없었으면 병 그림 위로 사진이 떠오른다
  const art = { cat: cat ?? 'whisky', tint: cat ? CAT_INK[cat] : C.muted, box: '90 4 180 220' } as const;
  const photo = uri && !failed ? uri : null;
  return (
    <View style={{ height, borderRadius: 12, backgroundColor: C.night, overflow: 'hidden' }}>
      {photo ? <ThumbPhoto key={photo} uri={photo} name={name} art={art} rise={!first} onFail={() => setFailed(true)} /> : <Backdrop {...art} />}
    </View>
  );
}
// 사진이 풀리는 동안 흰 칸이 번쩍이지 않게, 다 풀린 다음에 떠오른다. 한 번 본 사진은 바로 보여 준다
function ThumbPhoto({ uri, name, art, rise, onFail }: { uri: string; name: string; art: { cat: Bottle['cat']; tint: string; box: string }; rise: boolean; onFail: () => void }) {
  const cutout = isCutout(uri);
  const v = useRef(new Animated.Value(seen.has(uri) ? 1 : 0)).current;
  const show = () => { seen.add(uri); Animated.timing(v, { toValue: 1, duration: motionReduced() ? 0 : 240, useNativeDriver: true }).start(); };
  const img = { width: '100%', height: '100%' } as const;
  return (
    <>
      {cutout && <View style={OVER}><Backdrop {...art} bottle={false} /></View>}
      {/* 배경을 없앤 사진은 뒤가 비쳐서, 사진이 떠오르는 만큼 병 그림이 물러난다 */}
      {rise && <Animated.View style={{ ...OVER, opacity: cutout ? v.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) : 1 }}><Backdrop {...art} glow={!cutout} /></Animated.View>}
      <Animated.View style={{ ...OVER, backgroundColor: cutout ? 'transparent' : '#fff', opacity: v }}>
        {Platform.OS === 'web'
          ? React.createElement('img', { src: uri, alt: name, referrerPolicy: 'no-referrer', onLoad: show, onError: onFail, style: { ...img, objectFit: 'contain' } })
          : <Image source={{ uri }} resizeMode="contain" accessibilityIgnoresInvertColors onLoad={show} onError={onFail} style={img} />}
        {!cutout && <View pointerEvents="none" style={{ ...OVER, backgroundColor: paper(6) }} />}
      </Animated.View>
    </>
  );
}
