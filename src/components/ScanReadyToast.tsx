// ScanReadyToast — 다른 화면을 보는 동안 스캔이 끝났을 때 위쪽에 뜨는 알림. 보던 화면을 결과창으로 덮지 않는다.
import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { C, radius, shadow } from '../theme/tokens';
import { useAtlasInsets } from '../theme/useAtlasInsets';
import { BUState, useBU } from '../state/store';
import { ease, motionReduced } from './Motion';
import { Btn, CLOSE_BAR_H, T } from './ui';
import { displayName } from '../data/names';
import { tr } from '../i18n';

// 로그인 화면에서는 입력·로그인 도중에 빠져나가지 않도록 숨겼다가, 닫은 뒤에 보여 준다.
export const showScanReady = (s: Pick<BUState, 'scanReady' | 'page'>) => s.scanReady && s.page !== 'auth';

export function ScanReadyToast() {
  const { st, set } = useBU();
  const insets = useAtlasInsets();
  const top = st.page ? CLOSE_BAR_H : insets.headerTop; // 서브 화면에서는 '← 닫기'를 가리지 않게 그 아래에 띄운다
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: motionReduced() ? 0 : 260, easing: ease.out, useNativeDriver: true }).start();
  }, [v]);
  const r = st.scanResult;
  const found = r?.candidates.length ?? 0;
  const title = found ? tr('Scan finished', '스캔이 끝났어요') : r?.error ? tr('Scan failed', '스캔하지 못했어요') : tr('No matching bottle', '맞는 바틀을 찾지 못했어요');
  return (
    <Animated.View
      pointerEvents="box-none"
      style={{
        position: 'absolute', top, left: 12, right: 12, zIndex: 5, opacity: v,
        transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }) }],
      }}
    >
      <View accessibilityLiveRegion="polite" style={[{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: C.sheet, borderRadius: radius, borderWidth: 1, borderColor: C.neutral300, paddingVertical: 8, paddingLeft: 16, paddingRight: 8 }, shadow.lg]}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T sb style={{ fontSize: 14 }}>{title}</T>
          {found > 0 && (
            <T numberOfLines={1} style={{ fontSize: 12, color: C.muted }}>
              {found === 1 ? displayName(r!.candidates[0]) : tr(`${found} candidates`, `후보 ${found}개`)}
            </T>
          )}
        </View>
        {/* 스캔 화면으로 옮기면 store 가 결과창을 연다 */}
        <Btn kind="ghost" label={tr('View result', '결과 보기')} onPress={() => set({ tab: 'scan', page: null, backTo: null })} textStyle={{ color: C.accent700 }} />
        <Pressable
          accessibilityRole="button" accessibilityLabel={tr('Dismiss', '알림 닫기')} onPress={() => set({ scanReady: false })}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
        >
          <T style={{ fontSize: 16, color: C.muted }}>×</T>
        </Pressable>
      </View>
    </Animated.View>
  );
}
