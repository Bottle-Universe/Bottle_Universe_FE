import React, { useState } from 'react';
import { Image, Platform, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { BU, type Bottle } from '../data/bottles';
import { countryName } from '../data/dogam';
import { C, CAT_INK, paper, type as typography } from '../theme/tokens';
import { T } from './ui';

const shape = {
  whisky: 'M-12 23V61Q-12 69 -32 76Q-41 79 -41 91V195Q-41 204 -32 204H32Q41 204 41 195V91Q41 79 32 76Q12 69 12 61V23Z',
  wine: 'M-10 21V71C-10 92 -32 92 -32 115V199Q-32 205 -26 205H26Q32 205 32 199V115C32 92 10 92 10 71V21Z',
  beer: 'M-12 24C-13 108 -36 69 -36 126V196Q-36 205 -25 205H25Q36 205 36 196V126C36 69 13 108 12 24Z',
  sake: 'M-12 24V60C-12 82 -42 86 -39 128L-34 194Q-34 204 -24 204H24Q34 204 34 194L39 128C42 86 12 82 12 60V24Z',
};

// Decorative category art only. Never substitute a different product's label.
function Exhibit({ bottle, uri, masked }: { bottle: Bottle; uri?: string | null; masked: boolean }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const tint = masked ? C.muted : CAT_INK[bottle.cat];
  const photo = !masked && uri && !failed;
  // 상품 사진은 대부분 정사각이라 세로로 긴 틀에 넣으면 병이 작아진다 — 정사각 틀로 키운다
  const frame = { width: 192, height: 192 };
  return (
    <View style={{ height: 228, justifyContent: 'center', alignItems: 'center', backgroundColor: C.night, borderRadius: 22, overflow: 'hidden' }}>
      <Svg style={{ position: 'absolute' }} width="100%" height="100%" viewBox="0 0 360 228">
        <Defs>
          <RadialGradient id="aura">
            <Stop offset="0" stopColor={tint} stopOpacity={0.35} />
            <Stop offset="1" stopColor={tint} stopOpacity={0} />
          </RadialGradient>
          <LinearGradient id="glass" x1="0%" x2="100%" y1="0%" y2="0%">
            {['#090b16', tint, '#171628', tint, '#181524', '#080b18'].map((color,i) =>
              <Stop key={i} offset={[0,0.08,0.17,0.73,0.94,1][i]} stopColor={color} stopOpacity={i === 3 ? 0.38 : 0.94} />)}
          </LinearGradient>
        </Defs>
        <Circle cx={180} cy={116} r={154} fill="url(#aura)" />
        {/* 궤도 타원·점 장식은 화면 뒤 별 배경과 겹쳐 복잡해서 옅은 빛만 남긴다 */}
        <Ellipse cx={180} cy={204} rx={88} ry={12} fill="url(#aura)" />
        {(!photo || !loaded) && <G x={180}>
          <Path d={shape[bottle.cat]} fill="url(#glass)" stroke={tint} strokeOpacity={0.8} />
          <Rect x={-14} y={16} width={28} height={19} rx={3} fill={C.night} stroke={tint} />
          <Path d="M-13 29H13 M-13 32H13" stroke={tint} />
          <Rect x={-27} y={112} width={54} height={65} rx={4} fill={C.night} stroke={tint} />
          <Circle cx={0} cy={141} r={17} fill="none" stroke={tint} strokeOpacity={0.48} />
          <Path d="M0 128 Q2 139 13 141 Q2 143 0 154 Q-2 143 -13 141 Q-2 139 0 128 M-13 164H13V165H-13Z" fill={tint} />
        </G>}
      </Svg>
      {photo && <View style={{ opacity: loaded ? 1 : 0, width: 208, height: 208, borderRadius: 22, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        {Platform.OS === 'web'
        ? React.createElement('img', { src: uri, alt: bottle.ko, referrerPolicy: 'no-referrer', onLoad: () => setLoaded(true), onError: () => setFailed(true), style: { ...frame, position: 'relative', objectFit: 'contain' } })
        : <Image source={{ uri }} resizeMode="contain" accessibilityLabel={bottle.ko} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} style={frame} />}
        {/* 어두운 화면에서 흰 바탕이 눈부시지 않게 옅게 덮는다 */}
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: paper(6) }} />
      </View>}
    </View>
  );
}

export default function BottleDisplay({ bottle: b, uri, masked }: { bottle: Bottle; uri?: string | null; masked: boolean }) {
  const catName = BU.cats[b.cat].ko;
  // 부제 — 주종은 윗줄에 있으니 빼고 스타일만. 서버 주종 원문(en 자리에 들어옴, 예: "사케")이 주종과 같으면 겹치므로 뺀다.
  // 시음 표시는 상세 화면의 시음일 줄이 맡는다.
  const sub = [b.en !== b.ko && b.en !== catName && b.en, b.subKo.replace(catName + ' · ', '')].filter((v) => v && v !== catName);
  const meta = [BU.cats[b.cat].ko, b.country && countryName(b.country), b.abv > 0 && b.abv + '% vol'].filter(Boolean);
  return (
    <View style={{ gap: 8, marginTop: 8 }}>
      <Exhibit key={uri || b.id} bottle={b} uri={uri} masked={masked} />
      <T sb style={{ ...typography.sub, color: CAT_INK[b.cat], textAlign: 'center', marginTop: 10 }}>{meta.join('  ·  ')}</T>
      <T sb accessibilityRole="header" style={{ ...typography.title, textAlign: 'center' }}>{masked ? '???' : b.ko}</T>
      {!masked && sub.length > 0 && <T style={{ ...typography.sub, color: C.muted, textAlign: 'center' }}>{sub.join(' · ')}</T>}
    </View>
  );
}
