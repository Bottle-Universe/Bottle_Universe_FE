// UniverseView — GLView(expo-gl) + expo-three 렌더 루프 + 터치 제스처 + 3D 위 라벨 오버레이.
// UniverseEngine을 감싸 UniverseScreen의 props 계약을 제공한다.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GestureResponderEvent, LayoutChangeEvent, Text, View } from 'react-native';
import { GLView, ExpoWebGLRenderingContext } from 'expo-gl';
import { font } from '../theme/tokens';
import { UniverseEngine, LabelOut } from './UniverseEngine';

export interface UniverseViewProps {
  mode: 'space' | 'globe';
  focusId: string;
  cats: string;
  hiddenIds: string;
  onlyIds: string;
  autoRotate: boolean;
  visible: boolean; // 우주 탭이 실제로 보일 때만 true — 렌더 게이팅
  showCatLines: boolean;
}

type Touch = { id: number; x: number; y: number };
function mapTouches(list: GestureResponderEvent['nativeEvent']['touches']): Touch[] {
  return list.map((t) => ({ id: (t as unknown as { identifier: number }).identifier, x: t.locationX, y: t.locationY }));
}

export default function UniverseView(props: UniverseViewProps) {
  const engineRef = useRef<UniverseEngine | null>(null);
  const sizeRef = useRef({ w: 1, h: 1 });
  const propsRef = useRef(props);
  propsRef.current = props;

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
      const eng = new UniverseEngine({ onLabels }, {
        mode: p.mode, focusId: p.focusId, cats: p.cats, hiddenIds: p.hiddenIds, onlyIds: p.onlyIds, autoRotate: p.autoRotate, showCatLines: p.showCatLines,
      });
      engineRef.current = eng;
      const { w, h } = sizeRef.current;
      eng.init(gl, w, h);
      eng.setVisible(propsRef.current.visible); // 초기 가시성 반영 (스캐너 탭이면 렌더 안 함)
    } catch (e) {
      console.error('[BU GLView init]', e);
    }
  }, [onLabels]);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    sizeRef.current = { w: width, h: height };
    engineRef.current?.resize(width, height);
  }, []);

  // props → 엔진 세터
  useEffect(() => { engineRef.current?.setMode(props.mode); }, [props.mode]);
  // focusId는 focus||sel 합성값이라 "별 선택→Details→지구본에서 보기"처럼 focus가 그대로인 채
  // 모드만 바뀌는 경우 값이 안 변해 effect가 재실행되지 않는다. mode도 deps에 넣어
  // 모드 전환 시 항상 재포커스(카메라 이동)되도록 함.
  useEffect(() => { engineRef.current?.setFocus(props.focusId); }, [props.focusId, props.mode]);
  useEffect(() => { engineRef.current?.setCats(props.cats); }, [props.cats]);
  useEffect(() => { engineRef.current?.setHidden(props.hiddenIds); }, [props.hiddenIds]);
  useEffect(() => { engineRef.current?.setOnly(props.onlyIds); }, [props.onlyIds]);
  useEffect(() => { engineRef.current?.setAutoRotate(props.autoRotate); }, [props.autoRotate]);
  useEffect(() => { engineRef.current?.setVisible(props.visible); }, [props.visible]);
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
      style={{ flex: 1 }}
      onLayout={onLayout}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={grant}
      onResponderMove={move}
      onResponderRelease={release}
      onResponderTerminate={terminate}
    >
      <GLView style={{ flex: 1 }} onContextCreate={onContextCreate} />
      {/* 3D 위 바틀 라벨 — 터치 통과. translate(-50%,-170%) 근사: 140px 중앙정렬 + 위로 20px */}
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} pointerEvents="none">
        {labels.map((l) => (
          <View key={l.id} style={{ position: 'absolute', left: l.x - 70, top: l.y - 20, width: 140, alignItems: 'center' }}>
            <Text
              numberOfLines={1}
              style={{
                fontFamily: font.regular,
                fontSize: 10,
                letterSpacing: 0.2,
                color: darkBg ? 'rgba(242,241,244,0.9)' : 'rgba(32,30,29,0.82)',
                textShadowColor: darkBg ? 'rgba(5,6,13,0.95)' : 'rgba(243,242,242,0.95)',
                textShadowRadius: 6,
                textShadowOffset: { width: 0, height: 0 },
              }}
            >
              {l.text}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}
