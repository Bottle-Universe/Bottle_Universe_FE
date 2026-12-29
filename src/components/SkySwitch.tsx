// 별자리·지구본 전환 — 우주 화면 왼쪽 아래. 탭 바와 같은 유리 위에, 탭처럼 아이콘과 이름을 둔다.
// 흰색으로 채우는 것은 탭 바의 고른 탭뿐이라, 여기서는 고른 쪽을 옅게만 밝힌다.
import React from 'react';
import { Animated, View } from 'react-native';
import { C, ink } from '../theme/tokens';
import { tr } from '../i18n';
import { SKY_ROW } from './buddy/spots';
import { Glass } from './GlassTabs';
import { GlobeFabIcon, StarFabIcon } from './Icons';
import { Press } from './Motion';
import { T } from './ui';

type Mode = 'space' | 'globe';
const PAD = 4, SEG = (SKY_ROW.width - PAD * 2) / 2, R = SKY_ROW.height / 2, DIM = 0.58;

// slide 는 고른 쪽의 표시가 있는 곳(0 별자리, 1 지구본). 화면이 넘어가는 동안 우주 화면이 움직인다
export default function SkySwitch({ mode, slide, onChange }: { mode: Mode; slide: Animated.Value; onChange: (mode: Mode) => void }) {
  return (
    <View style={{ flexDirection: 'row', width: SKY_ROW.width, height: SKY_ROW.height, padding: PAD, borderRadius: R, overflow: 'hidden' }}>
      <Glass />
      <Animated.View pointerEvents="none" style={{ position: 'absolute', left: PAD, top: PAD, bottom: PAD, width: SEG, borderRadius: R - PAD, backgroundColor: ink(17),
        transform: [{ translateX: Animated.multiply(slide, SEG) }] }} />
      {(['space', 'globe'] as const).map((target) => {
        const space = target === 'space', Icon = space ? StarFabIcon : GlobeFabIcon, label = space ? tr('Stars', '별자리') : tr('Globe', '지구본');
        return (
          <Press key={target} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: mode === target }}
            onPress={() => onChange(target)} hitSlop={{ top: PAD, bottom: PAD }} scaleTo={0.92} style={{ width: SEG, alignItems: 'center', justifyContent: 'center' }}>
            <Animated.View style={{ alignItems: 'center', gap: 2, opacity: slide.interpolate({ inputRange: [0, 1], outputRange: space ? [1, DIM] : [DIM, 1] }) }}>
              <Icon size={21} color={C.text} />
              <T sb numberOfLines={1} style={{ fontSize: 11, color: C.text }}>{label}</T>
            </Animated.View>
          </Press>
        );
      })}
    </View>
  );
}
