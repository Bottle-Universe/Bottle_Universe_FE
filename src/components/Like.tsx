// 마신 술의 좋아요 — 상세 위 막대와 우주 별 카드의 하트 버튼, 도감 사진 위의 하트.
// 탐색 탭에서 드신 술과 비슷한 술을 고를 때 쓴다(data/alike.ts). 아직 마시지 않은 술에는 같은 자리에 관심(☆)이 있다.
import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { tr } from '../i18n';
import { useBU } from '../state/store';
import { C, paper } from '../theme/tokens';
import { HeartIcon } from './Icons';
import { motionReduced } from './Motion';

// 켜지면 한 번 통 튀는 하트
function Heart({ on, size }: { on: boolean; size: number }) {
  const s = useRef(new Animated.Value(1)).current, was = useRef(on);
  useEffect(() => {
    if (was.current === on) return;
    was.current = on;
    if (!on || motionReduced()) return;
    s.setValue(0.6);
    const a = Animated.spring(s, { toValue: 1, speed: 26, bounciness: 14, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [on, s]);
  return <Animated.View style={{ transform: [{ scale: s }] }}><HeartIcon size={size} color={on ? C.accent2 : C.text} on={on} /></Animated.View>;
}

// 하트 버튼 — 누르면 좋아요, 다시 누르면 취소
export function LikeButton({ id, from, size = 22, style }: { id: string; from: 'card' | 'detail'; size?: number; style?: StyleProp<ViewStyle> }) {
  const { st, setLike } = useBU(), on = !!st.likes[id];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={tr('Like', '좋아요')} accessibilityState={{ selected: on }} onPress={() => setLike(id, !on, from)}
      style={({ pressed }) => [{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 }, style]}>
      <Heart key={id} on={on} size={size} />
    </Pressable>
  );
}

// 사진 귀퉁이의 하트 — 밝은 사진 위에서도 보이게 어두운 동그라미 위에 놓는다
export function HeartMark({ on, size = 28 }: { on: boolean; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: paper(72) }}>
      <Heart on={on} size={Math.round(size * 0.58)} />
    </View>
  );
}
