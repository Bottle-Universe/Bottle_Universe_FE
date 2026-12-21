// IntensitySlider — 향미 세기(0~10) 입력용 슬라이더.
// 기본 슬라이더로는 '평가 전' 흐린 손잡이, 손가락 위 말풍선, 굵은 막대를 만들 수 없어 PanResponder + Animated 로 직접 그린다.
// 값이 null(평가 안 함)이면 손잡이를 가운데에 흐리게만 두고, 막대를 누르거나 끄는 순간 그 자리가 점수가 된다.
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityActionEvent, Animated, PanResponder, Platform, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { C } from '../theme/tokens';
import { T } from './ui';
import { motionReduced } from './Motion';
import { SCORE_MAX, SCORE_MIN } from '../reviews/axes';
import { scoreAt } from '../reviews/focus';

const H = 52; // 손으로 잡는 높이 — 막대(8px)보다 훨씬 넓게 둬서 대충 눌러도 잡힌다
const RAIL = 8;
const THUMB = 26;
const R = THUMB / 2; // 손잡이 중심이 막대 양 끝에서 이만큼 안쪽까지만 간다(0·10에서 손잡이가 막대 밖으로 나가지 않게)
const MID = Math.round((SCORE_MIN + SCORE_MAX) / 2);
const TIP_GAP = 24; // 말풍선이 손잡이 위로 떠 있는 높이

// 점수 → 손잡이 중심 x
const posOf = (v: number, w: number) => R + ((v - SCORE_MIN) / (SCORE_MAX - SCORE_MIN)) * Math.max(0, w - THUMB);

// 1점 바뀔 때마다 손끝에 가벼운 틱. 웹은 진동 API 지원이 들쭉날쭉해 끈다. 실패(저전력 모드 등)는 조용히 무시.
function tick() {
  if (Platform.OS === 'web') return;
  Haptics.selectionAsync().catch(() => {});
}

export function IntensitySlider({
  value, onChange, valueText, label, disabled, onSlidingChange,
}: {
  value: number | null;
  onChange: (v: number) => void;
  /** 화면 읽기·말풍선에 쓸 현재 값 설명(예: '꽤 달콤 (7)'). 평가 전이면 빈 문자열 */
  valueText: string;
  label: string;
  disabled?: boolean;
  /** 끄는 동안 바깥 스크롤을 잠그기 위한 알림 */
  onSlidingChange?: (sliding: boolean) => void;
}) {
  const [width, setWidth] = useState(0);
  const [tipW, setTipW] = useState(0);
  const x = useRef(new Animated.Value(posOf(value ?? MID, 0))).current;
  const press = useRef(new Animated.Value(0)).current; // 0 = 놓음, 1 = 잡고 있음(손잡이 확대 + 말풍선)

  // PanResponder 는 한 번만 만들고 최신 값은 ref 로 읽는다
  const live = useRef({ value, width, disabled, onChange, onSlidingChange });
  live.current = { value, width, disabled, onChange, onSlidingChange };
  const last = useRef<number | null>(value); // 마지막으로 알린 점수 — 같은 점수 안에서 움직이면 다시 알리지 않는다
  const dragging = useRef(false);
  const grantX = useRef(0);

  // 바깥에서 값이 바뀌면(지우기, 다른 기기 값 등) 손잡이를 그 자리로. 끄는 중에는 손가락을 따라가므로 건드리지 않는다.
  useEffect(() => {
    if (dragging.current) return;
    last.current = value;
    if (width > 0) x.setValue(posOf(value ?? MID, width));
  }, [value, width, x]);

  const pressTo = (to: number) => {
    if (motionReduced()) { press.setValue(to); return; }
    Animated.spring(press, { toValue: to, speed: 30, bounciness: 6, useNativeDriver: true }).start();
  };

  const moveTo = (px: number) => {
    const w = live.current.width;
    if (!(w > 0)) return;
    x.setValue(Math.max(R, Math.min(w - R, px)));
    const v = scoreAt(px - R, w - THUMB);
    if (v != null && v !== last.current) {
      last.current = v;
      tick();
      live.current.onChange(v);
    }
  };

  const release = () => {
    if (!dragging.current) return;
    dragging.current = false;
    pressTo(0);
    live.current.onSlidingChange?.(false);
    // 손가락이 눈금 사이에서 떨어지면 가장 가까운 눈금으로 살짝 붙는다
    const w = live.current.width;
    if (last.current != null && w > 0) {
      const to = posOf(last.current, w);
      if (motionReduced()) x.setValue(to);
      else Animated.spring(x, { toValue: to, speed: 40, bounciness: 4, useNativeDriver: true }).start();
    }
  };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !live.current.disabled,
      onMoveShouldSetPanResponder: () => !live.current.disabled,
      // 끄는 도중 시트 스크롤이 제스처를 가져가지 않게 한다
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        dragging.current = true;
        x.stopAnimation();
        // 자식은 모두 pointerEvents="none" 이라 locationX 는 항상 막대 영역 기준
        grantX.current = e.nativeEvent.locationX;
        pressTo(1);
        live.current.onSlidingChange?.(true);
        moveTo(grantX.current); // 누른 자리가 바로 점수 — 평가 전이면 이 순간 첫 점수가 된다
      },
      onPanResponderMove: (_e, g) => moveTo(grantX.current + g.dx),
      onPanResponderRelease: release,
      onPanResponderTerminate: release,
    }),
  ).current;

  // 화면 읽기: 위·아래로 쓸어 1점씩. 평가 전이면 첫 동작에서 가운데(5)부터 시작한다.
  const onA11y = (e: AccessibilityActionEvent) => {
    if (disabled) return;
    const cur = value;
    const step = e.nativeEvent.actionName === 'increment' ? 1 : e.nativeEvent.actionName === 'decrement' ? -1 : 0;
    if (!step) return;
    const next = cur == null ? MID : Math.max(SCORE_MIN, Math.min(SCORE_MAX, cur + step));
    if (next !== cur) onChange(next);
  };

  const rated = value != null;
  // 채운 막대 — 막대 폭만 한 그라데이션을 '창' 안에 두고, 창은 손잡이까지만 보이게 민다.
  // 그라데이션은 반대로 밀어 제자리에 고정 → 약하면 옅은 금색, 강할수록 진한 금색까지 드러난다.
  const winX = Animated.subtract(x, width);
  const gradX = Animated.subtract(width, x);
  const tipX = width > tipW && tipW > 0
    ? x.interpolate({ inputRange: [tipW / 2, width - tipW / 2], outputRange: [0, width - tipW], extrapolate: 'clamp' })
    : 0;

  return (
    <View
      {...pan.panHandlers}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ height: H, justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: valueText || undefined }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={onA11y}
    >
      {/* 막대 */}
      <View pointerEvents="none" style={{ height: RAIL, borderRadius: RAIL / 2, backgroundColor: C.neutral300, overflow: 'hidden' }}>
        {rated && width > 0 && (
          <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width, overflow: 'hidden', transform: [{ translateX: winX }] }}>
            <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width, transform: [{ translateX: gradX }] }}>
              <LinearGradient colors={[C.goldSoft, C.gold]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} />
            </Animated.View>
          </Animated.View>
        )}
      </View>

      {/* 손잡이 — 평가 전엔 흐리고 작게(아직 저장되지 않는 자리 표시) */}
      {width > 0 && (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute', left: -R, top: H / 2 - R, width: THUMB, height: THUMB,
            transform: [{ translateX: x }, { scale: press.interpolate({ inputRange: [0, 1], outputRange: [rated ? 1 : 0.8, 1.15] }) }],
          }}
        >
          <View
            style={{
              flex: 1, borderRadius: R, backgroundColor: C.accent, opacity: rated ? 1 : 0.35,
              shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 3,
            }}
          />
        </Animated.View>
      )}

      {/* 말풍선 — 잡고 있는 동안 손잡이 위에 현재 세기. 손가락에 가리는 자리 대신 바로 위에서 보인다 */}
      {width > 0 && rated && (
        <Animated.View
          pointerEvents="none"
          onLayout={(e) => setTipW(e.nativeEvent.layout.width)}
          style={{
            position: 'absolute', left: 0, top: H / 2 - R - TIP_GAP,
            paddingHorizontal: 9, paddingVertical: 3, borderRadius: 9, backgroundColor: C.gold,
            opacity: press,
            transform: [{ translateX: tipX }, { translateY: press.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }) }],
          }}
        >
          <T sb numberOfLines={1} style={{ fontSize: 12, color: C.bg }}>{valueText}</T>
        </Animated.View>
      )}
    </View>
  );
}
