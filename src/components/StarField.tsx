// StarField — 화면 배경에 옅은 별 몇 개. 인디고 나이트 시스템의 우주 모티프.
// 절제 원칙: 화면당 6~8개, 저투명. seed로 화면마다 배치가 달라지되 결정적(리렌더 안정).
import React, { useMemo } from 'react';
import { View } from 'react-native';

function rand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

export default function StarField({ seed = 1, count = 7, height = 260 }: { seed?: number; count?: number; height?: number }) {
  const stars = useMemo(() => {
    const r = rand(seed * 9973);
    return Array.from({ length: count }, () => ({
      top: Math.round(r() * height),
      leftPct: Math.round(r() * 96) + 2,
      size: r() < 0.25 ? 2.5 : 1.5,
      opacity: 0.18 + r() * 0.25,
    }));
  }, [seed, count, height]);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height }}>
      {stars.map((s, i) => (
        <View
          key={i}
          style={{
            position: 'absolute', top: s.top, left: `${s.leftPct}%`,
            width: s.size, height: s.size, borderRadius: s.size / 2,
            backgroundColor: '#eef0fa', opacity: s.opacity,
          }}
        />
      ))}
    </View>
  );
}
