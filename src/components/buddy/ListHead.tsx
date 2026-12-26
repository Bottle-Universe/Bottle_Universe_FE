// 추천 리스트의 머리 — 길잡이가 왼쪽에 앉아 옆의 말풍선으로 목록을 소개한다. 누르면 제자리에서 폴짝 뛴다.
import React, { useEffect } from 'react';
import { Animated, Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { C } from '../../theme/tokens';
import { ChevronIcon } from '../Icons';
import { FadePresence, PressScale, Reveal } from '../Motion';
import { CLOSE_BAR_H, T } from '../ui';
import { Speech } from './Bubble';
import { Buddy } from './Buddy';
import { cheer, speak } from './motion';
import { useFlying } from './seat';
import { FOOT, SEAT, SIDE, TOP, path } from './spots';

export const HEAD = { top: CLOSE_BAR_H + 12, side: 20 }; // 목록 안에서 머리가 시작하는 높이와 좌우 여백
const AT = { x: SEAT.x - HEAD.side, y: SEAT.y - HEAD.top, u: SEAT.u }; // 머리 안에서 앉는 자리
const SIT = path(AT, AT), REST = new Animated.Value(1);
const TEXT = { left: AT.x + SIDE * AT.u + 17, top: 6 };

// on = 이 목록을 보고 있고, 다른 화면이 덮고 있지 않다. reply 는 길잡이의 말에 답하는 버튼 — 말풍선이 피어난 다음에 그 아래로 떠오른다
export function ListHead({ text, on, reply }: { text: string; on: boolean; reply?: { label: string; onPress: () => void } }) {
  const flying = useFlying(), talking = on && !flying;
  useEffect(() => { if (talking) speak(true); }, [talking, text]);
  return (
    <View style={{ minHeight: AT.y + FOOT * AT.u, paddingLeft: TEXT.left, paddingTop: TEXT.top }}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="box-none" style={{ position: 'absolute', left: 0, top: 0, opacity: flying ? 0 : 1 }}>
        <Buddy path={SIT} go={REST} />
        <Pressable accessible={false} onPress={() => { Haptics.selectionAsync().catch(() => {}); cheer(); }}
          style={{ position: 'absolute', left: AT.x - SIDE * AT.u, top: AT.y - TOP * AT.u, width: SIDE * AT.u * 2, height: (TOP + FOOT) * AT.u }} />
      </View>
      <Speech text={text} on={talking} />
      {reply && (
        <FadePresence show={talking} duration={150}>
          <Reveal guard delay={240} dy={8} style={{ alignSelf: 'flex-start', marginTop: 12 }}>
            <PressScale accessibilityRole="button" onPress={reply.onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 46, paddingLeft: 18, paddingRight: 14, borderRadius: 23, backgroundColor: 'rgba(66,68,84,0.62)' }}>
              <T sb style={{ fontSize: 16 }}>{reply.label}</T>
              <ChevronIcon size={14} color={C.muted} />
            </PressScale>
          </Reveal>
        </FadePresence>
      )}
    </View>
  );
}
