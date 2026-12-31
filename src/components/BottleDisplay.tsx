import React, { useMemo, useState } from 'react';
import { Animated, Image, Modal, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Image as Photo } from 'expo-image';
import { BU, subtitleOf, type Bottle } from '../data/bottles';
import { isCutout } from '../catalog/cutout';
import { lostPhoto } from '../catalog/photos';
import { abvText } from '../data/abv';
import { originalName } from '../data/names';
import { countryName } from '../data/dogam';
import { C, CAT_INK, type as typography } from '../theme/tokens';
import { BOTTLES, DIM_GLOW } from './bottleArt';
import { Btn, T } from './ui';
import { Press, motionReduced } from './Motion';
import { tr } from '../i18n';
import { dedupeParts } from '../lib/detailText';

// 풀어 둔 사진이 메모리를 끝없이 차지하지 않게 한다. 목록의 사진은 줄여서만 풀어(fit) 백 장 넘게 들어간다
const MB = 1024 * 1024;
if (Platform.OS === 'ios') Photo.configureCache({ maxMemoryCost: 64 * MB, maxDiskSize: 200 * MB });

// 상품 그림 — 흰 종이 위에 주종 병 그림을 깔아 두고, 사진이 다 풀리면 그 위로 떠오른다(이미 본 사진은 바로). 사진이 없으면 병 그림만 남는다. 다른 상품의 라벨로 대신하지 않는다.
// 배경을 없앤 사진과 흰 배경의 사진이 섞여 온다. 종이와 사진을 함께 C.mat 으로 덮어 모두 같은 바탕에 놓인 것처럼 맞추고, 어두운 화면에서 눈부시지 않게 한다.
// 아직 가려 둔 술(night)은 종이 없이 밤하늘에 흐린 병만 둔다.
const FILL = { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' } as const;
const Art = ({ source, zoom }: { source: number; zoom: number }) => <Image source={source} resizeMode="contain" fadeDuration={0} style={{ ...FILL, transform: [{ scale: zoom }] }} />;
const seen = new Set<string>(); // 한 번 다 풀어 본 사진 — 다시 볼 때는 바로 보여 준다
// iOS 는 칸의 크기대로 풀게 하면, 작은 칸에서 먼저 푼 사진을 큰 칸에도 내주고 그대로 저장까지 해서 한 번 흐려진 사진이 계속 흐리다(SDWebImage 5.21, cachePolicy 'memory-disk').
// 그래서 어느 칸이든 같은 높이(SHARP)로 풀어 두고 칸에 맞춰 줄여 보인다. 그보다 큰 칸은 저장해 둔 원본을 그대로 푼다.
const SHARP = 160;
function fit(h: number) {
  const k = Platform.OS === 'ios' ? Math.max(1, SHARP / h) : 1, side = `${100 * k}%` as const, off = `${50 - 50 * k}%` as const;
  return { position: 'absolute', top: off, left: off, width: side, height: side, transform: [{ scale: 1 / k }] } as const;
}
const PAPER = '#fff', Mat = () => <View pointerEvents="none" style={{ ...FILL, backgroundColor: C.mat }} />;
// h 는 칸의 높이
function Picture({ cat, dim, night, uri, name, h, zoom = 1, ms = 240, onShow, onFail }: {
  cat: Bottle['cat']; dim: boolean; night?: boolean; uri: string | null; name: string; h: number; zoom?: number; ms?: number; onShow?: () => void; onFail: (uri: string) => void;
}) {
  const it = useMemo(() => { const had = !!uri && seen.has(uri); return { v: new Animated.Value(had ? 1 : 0), first: !had, shown: false }; }, [uri]), { v, first } = it;
  const cutout = !!uri && isCutout(uri), art = BOTTLES[cat], bottle = <Art source={dim ? art.dim : art.bottle} zoom={zoom} />;
  // smoothNext 로 배치가 움직이는 동안 iOS 는 사진을 몇 밀리초마다 새로 불러 onLoad 를 또 보낸다. 처음 한 번만 받는다 — 번번이 다시 떠오르게 하면 그때마다 화면을 다시 그린다
  const show = () => {
    if (it.shown) return;
    it.shown = true; seen.add(uri!); onShow?.();
    if (first) Animated.timing(v, { toValue: 1, duration: motionReduced() ? 0 : ms, useNativeDriver: true }).start();
  };
  const fail = () => { lostPhoto(uri!); onFail(uri!); };
  return (
    <>
      {night && <Art source={DIM_GLOW} zoom={zoom} />}
      {/* 배경을 없앤 사진은 뒤가 비쳐서, 사진이 떠오르는 만큼 병 그림이 물러난다 */}
      {first && (cutout ? <Animated.View style={{ ...FILL, opacity: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }}>{bottle}</Animated.View> : bottle)}
      {!!uri && (
        <Animated.View key={uri} style={{ ...FILL, opacity: v, backgroundColor: cutout ? 'transparent' : PAPER }}>
          {Platform.OS === 'web'
            ? React.createElement('img', { src: uri, alt: name, referrerPolicy: 'no-referrer', onLoad: show, onError: fail, style: { width: '100%', height: '100%', objectFit: 'contain' } })
            : <Photo source={uri} contentFit="contain" cachePolicy={h > SHARP ? 'disk' : 'memory-disk'} enforceEarlyResizing={h <= SHARP} accessibilityIgnoresInvertColors onLoad={show} onError={fail} style={fit(h)} />}
        </Animated.View>
      )}
      {!night && <Mat />}
    </>
  );
}

// 상세 화면의 상품 그림 — 사진이 있든 없든 같은 크기·같은 자리. 뜬 사진은 눌러서 크게 본다.
const ART = { width: 116, height: 148, borderRadius: 18 } as const, ZOOM = 180 / 168; // 병 그림을 틀에 더 꽉 차게
function ProductArt({ bottle, masked, uri, onFail }: { bottle: Bottle; masked: boolean; uri: string | null; onFail: (uri: string) => void }) {
  const [shown, setShown] = useState<string | null>(null), [open, setOpen] = useState(false); // shown 은 다 풀린 사진
  const on = !!uri && shown === uri;
  return (
    <>
      <Press disabled={!on} onPress={() => setOpen(true)} accessible={on} accessibilityRole="imagebutton" accessibilityLabel={on ? tr(`Photo of ${bottle.ko}, view larger`, `${bottle.ko} 사진 크게 보기`) : undefined}>
        <View style={{ ...ART, backgroundColor: masked ? C.night : PAPER, overflow: 'hidden' }}>
          <Picture cat={bottle.cat} dim={masked} night={masked} uri={uri} name={bottle.ko} h={ART.height} zoom={ZOOM} ms={280} onShow={() => setShown(uri)} onFail={onFail} />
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
            <View style={{ ...box, borderRadius: 22, backgroundColor: PAPER, overflow: 'hidden' }}>
              {Platform.OS === 'web'
                ? React.createElement('img', { src: uri, alt: name, referrerPolicy: 'no-referrer', style: { width: '100%', height: '100%', objectFit: 'contain' } })
                : <Photo source={uri} contentFit="contain" cachePolicy="disk" allowDownscaling={false} accessibilityLabel={name} style={{ width: '100%', height: '100%' }} />}
              <Mat />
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
  const [failed, setFailed] = useState<string | null>(null); // 받지 못한 사진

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
      <ProductArt bottle={b} masked={masked} uri={!masked && uri && uri !== failed ? uri : null} onFail={setFailed} />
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
export function BottleThumb({ cat, uri, name, height, round = 12 }: { cat: Bottle['cat'] | null; uri?: string | null; name: string; height: number; round?: number }) {
  const [failed, setFailed] = useState<string | null>(null); // 받지 못한 사진
  return (
    <View style={{ height, borderRadius: round, backgroundColor: PAPER, overflow: 'hidden' }}>
      <Picture cat={cat ?? 'whisky'} dim={!cat} uri={uri && uri !== failed ? uri : null} name={name} h={height} onFail={setFailed} />
    </View>
  );
}
