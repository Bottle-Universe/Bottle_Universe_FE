// IntroScreen — 앱 첫 진입 랜딩. 성도(Star Walk) 컨셉: 마신 술이 별자리가 된다는 서사를
// 밤하늘 + 병 모양 별자리로 보여준다. 서체는 시스템 산세리프(굵게) — 우주 탭과 톤 통일.
// store.introOn 이 true일 때 최상위에 덮이고, '탐험 시작'으로 닫힌다.
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';
import { useBU } from '../state/store';
import { font } from '../theme/tokens';
import { tr } from '../i18n';

const NIGHT = '#0b0e1a';
const LINE = 'rgba(139,157,255,0.4)';
const WHITE = '#eef0fa';
const MUTED = '#6d7392';
const CYAN = '#8b9dff'; // 페리윙클 (인디고 나이트 주 액센트)
const MAGENTA = '#e57fae';
const YELLOW = '#f0c96a';

// 흩뿌린 별 (viewBox 300×600)
const STARS: [number, number, number, number][] = [
  [40, 60, 1, 0.5], [250, 50, 1.4, 0.7], [210, 110, 1, 0.4], [70, 150, 1, 0.5],
  [270, 190, 1, 0.4], [30, 230, 1.2, 0.6], [265, 300, 1, 0.45], [55, 340, 1, 0.5],
  [230, 380, 1.2, 0.5], [90, 420, 1, 0.4], [180, 70, 1, 0.5], [120, 470, 1, 0.4],
];

// 병 모양 별자리 노드
const NODES: [number, number, number, string][] = [
  [130, 150, 3, CYAN], [170, 150, 3, WHITE],
  [130, 200, 2.5, YELLOW], [170, 200, 2.5, WHITE],
  [110, 340, 4, MAGENTA], [190, 340, 4, CYAN],
];

function Constellation() {
  return (
    <Svg style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} width="100%" height="100%" viewBox="0 0 300 600" preserveAspectRatio="xMidYMid slice">
      {STARS.map(([x, y, r, o], i) => (
        <Circle key={'s' + i} cx={x} cy={y} r={r} fill="#ffffff" opacity={o} />
      ))}
      {/* 병 윤곽 라인 */}
      <Line x1={130} y1={150} x2={170} y2={150} stroke={LINE} strokeWidth={1} />
      <Line x1={130} y1={150} x2={130} y2={200} stroke={LINE} strokeWidth={1} />
      <Line x1={170} y1={150} x2={170} y2={200} stroke={LINE} strokeWidth={1} />
      <Line x1={130} y1={200} x2={110} y2={340} stroke={LINE} strokeWidth={1} />
      <Line x1={170} y1={200} x2={190} y2={340} stroke={LINE} strokeWidth={1} />
      <Line x1={110} y1={340} x2={190} y2={340} stroke={LINE} strokeWidth={1} />
      {NODES.map(([x, y, r, c], i) => (
        <Circle key={'n' + i} cx={x} cy={y} r={r} fill={c} />
      ))}
    </Svg>
  );
}

export default function IntroScreen() {
  const { set } = useBU();
  const enter = (tab: 'universe' | 'scan') =>
    set(tab === 'universe'
      ? { introOn: false, tab: 'universe', uniMode: 'space' }
      : { introOn: false, tab: 'scan' });

  return (
    <View style={{ flex: 1, backgroundColor: NIGHT }}>
      <Constellation />

      {/* 하단 콘텐츠 — 시스템 산세리프(굵게) */}
      <View style={{ flex: 1, justifyContent: 'flex-end', paddingHorizontal: 30, paddingBottom: 46 }}>
        <Text style={{ fontFamily: font.semibold, fontSize: 11, letterSpacing: 2.4, color: CYAN, marginBottom: 14 }}>
          {tr('SCAN · TASTE · MAP', '스캔 · 시음 · 지도')}
        </Text>
        <Text style={{ fontFamily: font.semibold, fontSize: 38, lineHeight: 42, color: WHITE, letterSpacing: -0.6 }}>
          Bottle
        </Text>
        <Text style={{ fontFamily: font.semibold, fontSize: 38, lineHeight: 44, color: CYAN, letterSpacing: -0.6, marginBottom: 16 }}>
          Universe
        </Text>
        <Text style={{ fontFamily: font.regular, fontSize: 13.5, lineHeight: 20, color: MUTED, maxWidth: 250, marginBottom: 30 }}>
          {tr('Every bottle you taste becomes a star. Scan a label to chart your flavor cosmos and world map.', '마신 술 한 병 한 병이 별이 됩니다. 라벨을 스캔해 나만의 향미 우주와 세계 지도를 그려 보세요.')}
        </Text>

        <Pressable
          onPress={() => enter('universe')}
          style={({ pressed }) => [
            { backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.30)', borderRadius: 4, paddingVertical: 14, alignItems: 'center' },
            pressed && { opacity: 0.75 },
          ]}
        >
          <Text style={{ fontFamily: font.semibold, fontSize: 15, color: WHITE }}>{tr('Start exploring', '탐험 시작')}</Text>
        </Pressable>

        <Pressable onPress={() => enter('scan')} style={({ pressed }) => [{ alignItems: 'center', paddingVertical: 12 }, pressed && { opacity: 0.6 }]}>
          <Text style={{ fontFamily: font.medium, fontSize: 13, color: CYAN }}>{tr('Scan a bottle now', '지금 바틀 스캔하기')}</Text>
        </Pressable>
      </View>
    </View>
  );
}
