// UniverseView — GLView(expo-gl) + expo-three 렌더 루프 + 터치 제스처 + 3D 위 라벨 오버레이.
// UniverseEngine을 감싸 UniverseScreen의 props 계약을 제공한다.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Easing, PixelRatio, Platform, GestureResponderEvent, LayoutChangeEvent, Text, View } from 'react-native';
import { GLView, ExpoWebGLRenderingContext } from 'expo-gl';
import { KEEP_WORDS } from '../components/ui';
import { C, font } from '../theme/tokens';
import { UniverseEngine, LabelOut } from './UniverseEngine';
import type { GuideRequest } from './guideStars';
import { keepUnits, tr } from '../i18n';

export interface UniverseViewProps {
  mode: 'space' | 'globe';
  onBirthEnd: () => void;
  birth: { id: string; first: boolean; guide?: boolean } | null;
  guides?: GuideRequest | null; // 고른 별 둘레의 추천(속 빈 별)
  lift?: number; // 아래쪽 카드에 가리지 않게 하늘을 위로 올릴 높이(px)
  focusId: string;
  cats: string;
  hiddenIds: string;
  onlyIds: string;
  autoRotate: boolean;
  motion: boolean;
  visible: boolean; // 우주 탭이 실제로 보일 때만 true — 렌더 게이팅
  showCatLines: boolean;
}

type Touch = { id: number; x: number; y: number };
function mapTouches(list: GestureResponderEvent['nativeEvent']['touches']): Touch[] {
  return list.map((t) => ({ id: (t as unknown as { identifier: number }).identifier, x: t.locationX, y: t.locationY }));
}

// 길잡이 별 이름 — 속 빈 별 위에 두 줄까지. 화면 가장자리에서는 안쪽으로 당긴다.
const NAME_W = 118;
function GuideName({ label: l, width }: { label: LabelOut; width: number }) {
  const left = Math.max(10, Math.min(width - NAME_W - 10, l.x - NAME_W / 2));
  return (
    <View style={{ position: 'absolute', left, top: l.y - 14 - 34, width: NAME_W, height: 34, justifyContent: 'flex-end', opacity: l.o ?? 1 }}>
      <Text
        accessible accessibilityRole="button" accessibilityState={{ selected: !!l.on }} accessibilityLabel={tr(`Suggested: ${l.text}`, `추천: ${l.text}`)}
        numberOfLines={2} lineBreakStrategyIOS="hangul-word"
        style={[KEEP_WORDS, {
          fontFamily: l.on ? font.semibold : font.regular, fontSize: 12.5, lineHeight: 16, textAlign: 'center', color: C.text,
          textShadowColor: C.night, textShadowRadius: 6, textShadowOffset: { width: 0, height: 0 },
        }]}
      >
        {keepUnits(l.text)}
      </Text>
    </View>
  );
}

export default function UniverseView(props: UniverseViewProps) {
  // iOS 3x에서도 3D 버퍼만 2x로 제한한다. 글자와 터치는 원래 좌표를 사용한다.
  const scale = Platform.OS === 'ios' ? Math.max(1, PixelRatio.get() / 2) : 1;
  const side = `${100 / scale}%` as const;
  const engineRef = useRef<UniverseEngine | null>(null);
  const sizeRef = useRef({ w: 1, h: 1 });
  const propsRef = useRef(props);
  propsRef.current = props;

  // 전환마다 고유한 값을 만들어 빠른 재탭에도 이전 GL 프레임이 노출되지 않게 한다.
  const reveal = useMemo(() => new Animated.Value(0), [props.mode]);
  const revealRef = useRef(reveal);
  useLayoutEffect(() => {
    revealRef.current = reveal;
    return () => reveal.stopAnimation();
  }, [reveal]);
  const onPresented = useCallback((mode: UniverseViewProps['mode'] | null) => {
    const value = revealRef.current;
    if (!mode) { value.setValue(0); return; }
    if (mode !== propsRef.current.mode) return;
    if (!propsRef.current.motion) { value.setValue(1); return; }
    Animated.timing(value, {
      toValue: 1, duration: 190, easing: Easing.out(Easing.cubic), useNativeDriver: true,
    }).start();
  }, []);
  const [active, setActive] = useState(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => sub.remove();
  }, []);

  const [size, setSize] = useState({ w: 0, h: 0 });
  const [labels, setLabels] = useState<LabelOut[]>([]);
  const [darkBg, setDarkBg] = useState(props.mode === 'space');

  const onLabels = useCallback((out: LabelOut[], dark: boolean) => {
    setLabels(out);
    setDarkBg(dark);
  }, []);

  const onContextCreate = useCallback((gl: ExpoWebGLRenderingContext) => {
    console.log('[BU] onContextCreate fired, drawingBufferWidth=', gl.drawingBufferWidth);
    try {
      const p = propsRef.current;
      engineRef.current?.dispose();
      onPresented(null);
      const eng = new UniverseEngine({ onPresented, onLabels, onBirthEnd: () => propsRef.current.onBirthEnd() }, {
        mode: p.mode, focusId: p.focusId, cats: p.cats, hiddenIds: p.hiddenIds, onlyIds: p.onlyIds, autoRotate: p.autoRotate, showCatLines: p.showCatLines,
      });
      engineRef.current = eng;
      // 웹에서는 화면 크기를 재기 전에 GL 이 먼저 준비되기도 한다. 그대로 쓰면 별이 화면만 하게 커져 하늘이 하얘진다
      if (sizeRef.current.w <= 1) {
        const dpr = PixelRatio.get() / scale;
        sizeRef.current = { w: gl.drawingBufferWidth / dpr, h: gl.drawingBufferHeight / dpr };
      }
      const { w, h } = sizeRef.current;
      eng.init(gl, w, h);
      eng.setStill(!p.motion);
      eng.setLift(p.lift ?? 0);
      eng.setGuides(p.guides ?? null);
      eng.setBirth(propsRef.current.birth);
      eng.setVisible(p.visible && AppState.currentState !== 'background' && AppState.currentState !== 'inactive'); // 초기 가시성 반영 (스캐너 탭이면 렌더 안 함)
    } catch (e) {
      console.error('[BU GLView init]', e);
    }
  }, [onLabels, onPresented, scale]);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    sizeRef.current = { w: width, h: height };
    setSize({ w: width, h: height });
    engineRef.current?.resize(width, height);
  }, []);

  // props → 엔진 세터
  useLayoutEffect(() => {
    engineRef.current?.setMode(props.mode);
  }, [props.mode]);
  // focusId는 focus||sel 합성값이라 "별 선택→Details→지구본에서 보기"처럼 focus가 그대로인 채
  // 모드만 바뀌는 경우 값이 안 변해 effect가 재실행되지 않는다. mode도 deps에 넣어
  // 모드 전환 시 항상 재포커스(카메라 이동)되도록 함.
  useLayoutEffect(() => { engineRef.current?.setFocus(props.focusId); }, [props.focusId, props.mode]);
  useEffect(() => { engineRef.current?.setStill(!props.motion); }, [props.motion]);
  useEffect(() => { engineRef.current?.setLift(props.lift ?? 0); }, [props.lift]);
  useEffect(() => { engineRef.current?.setBirth(props.birth); }, [props.birth]);
  // 탄생 다음에 — 기록한 추천이 있던 자리를 엔진이 찾은 뒤에 접는다
  useEffect(() => { engineRef.current?.setGuides(props.guides ?? null); }, [props.guides, props.mode]);
  useEffect(() => { engineRef.current?.setCats(props.cats); }, [props.cats]);
  useEffect(() => { engineRef.current?.setHidden(props.hiddenIds); }, [props.hiddenIds]);
  useEffect(() => { engineRef.current?.setOnly(props.onlyIds); }, [props.onlyIds]);
  useEffect(() => { engineRef.current?.setAutoRotate(props.autoRotate); }, [props.autoRotate]);
  useLayoutEffect(() => { engineRef.current?.setVisible(props.visible && active); }, [props.visible, active]);
  useEffect(() => { engineRef.current?.setShowCatLines(props.showCatLines); }, [props.showCatLines]);

  useEffect(() => () => { engineRef.current?.dispose(); engineRef.current = null; }, []);

  const grant = useCallback((e: GestureResponderEvent) => { engineRef.current?.touchStart(mapTouches(e.nativeEvent.touches)); }, []);
  const move = useCallback((e: GestureResponderEvent) => { engineRef.current?.touchMove(mapTouches(e.nativeEvent.touches)); }, []);
  const release = useCallback((e: GestureResponderEvent) => {
    engineRef.current?.touchEnd(mapTouches(e.nativeEvent.touches), mapTouches(e.nativeEvent.changedTouches));
  }, []);
  // 제스처가 다른 오버레이로 넘어가 종료(terminate)될 때 — 멈춘 터치가 남아 지구본이 먹통되는 것 방지
  const terminate = useCallback(() => { engineRef.current?.touchCancel(); }, []);

  return (
    <View
      style={{ flex: 1, overflow: 'hidden' }}
      onLayout={onLayout}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={grant}
      onResponderMove={move}
      onResponderRelease={release}
      onResponderTerminate={terminate}
    >
      <Animated.View pointerEvents="none" style={{
        flex: 1, opacity: reveal, alignItems: 'center', justifyContent: 'center',
        transform: [{ scale: reveal.interpolate({ inputRange: [0, 1], outputRange: [props.mode === 'globe' ? 0.95 : 1.05, 1] }) }],
      }}>
        <View collapsable={false} style={{ width: side, height: side, transform: [{ scale }] }}>
          <GLView msaaSamples={0} style={{ flex: 1 }} onContextCreate={onContextCreate} />
        </View>
        {/* 3D 위 바틀 라벨 — 터치 통과. translate(-50%,-170%) 근사: 152px 중앙정렬 + 위로 32px */}
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} pointerEvents="none">
          {!props.birth && labels.map((l) => (l.kind === 'guide' ? <GuideName key={'g' + l.id} label={l} width={size.w} /> : (
            <View key={l.id} style={{ position: 'absolute', left: l.x - (l.kind ? 110 : 76), top: l.kind === 'anchor' ? l.y + 15 : l.y - 32, width: l.kind ? 220 : 152, alignItems: 'center', opacity: l.o ?? 1 }}>
              <Text
                numberOfLines={l.kind ? 2 : 1}
                style={{
                  fontFamily: l.kind === 'anchor' ? font.semibold : font.regular,
                  fontSize: darkBg ? 13 : 11,
                  letterSpacing: 0.2,
                  color: C.text,
                  textShadowColor: C.night,
                  textShadowRadius: 6,
                  textShadowOffset: { width: 0, height: 0 },
                }}
              >
                {l.text}
              </Text>
            </View>
          )))}
        </View>
      </Animated.View>
    </View>
  );
}
