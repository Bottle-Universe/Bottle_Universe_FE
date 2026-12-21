// PhotoCropper — 사진첩에서 고른 사진 위에 자르기 상자를 띄운다. 라벨을 누르면 그 자리에 상자가 생기고,
// 모서리·변을 끌어 크기를, 안쪽을 끌어 위치를 바꾼다.
// 앨범 기본 자르기(allowsEditing)는 iOS 에서 정사각형만 되어 세로로 긴 병·라벨에 맞지 않아 직접 그린다.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, PanResponder, Platform, StyleSheet, View, ViewStyle } from 'react-native';
import { C } from '../theme/tokens';
import { CROP_TAP_SLOP, CropBox, CropGrip, dragCrop, fitContain, FULL_CROP, hitCrop, isFullCrop, minCropSize, Size, tapCrop } from '../scan/crop';
import { T } from './ui';
import { tr } from '../i18n';

// 사진은 화면 너비에 꽉 채운다. Android 는 화면 끝을 쓸면 시스템 뒤로가기가 되어, 사진 끝의 변을 잡을 수 있게 여백을 둔다
const PAD = Platform.OS === 'android' ? 20 : 0;
const RADIUS = 16;
const CORNER = 22;
const EDGE = 26; // 변 가운데 손잡이 길이
const DIM = 'rgba(6,7,11,0.66)'; // 상자 밖 — 고른 부분만 눈에 띄게 한다
// 모바일 웹에서 세로로 끌 때 브라우저가 스크롤·당겨서 새로고침으로 터치를 가져가지 않게 한다
const WEB_DRAG = Platform.OS === 'web' ? ({ touchAction: 'none', userSelect: 'none' } as unknown as ViewStyle) : null;

export function PhotoCropper({ uri, size, crop, onChange, disabled }: {
  uri: string;
  size: Size;
  crop: CropBox;
  onChange: (box: CropBox) => void;
  disabled?: boolean;
}) {
  const [area, setArea] = useState<Size>({ width: 0, height: 0 });
  // 끄는 동안에는 여기서만 다시 그리고, 손을 떼면 onChange 로 한 번 저장한다(전역 상태를 매 프레임 바꾸지 않음).
  const [box, setBox] = useState(crop);
  useEffect(() => { setBox(crop); }, [crop, uri]);

  const frame = useMemo(() => fitContain(size, area, PAD), [size, area]);
  const live = useRef({ box, frame, size, onChange, disabled });
  live.current = { box, frame, size, onChange, disabled };
  const drag = useRef<{ grip: CropGrip | null; point: { x: number; y: number }; start: CropBox; last: CropBox; moved: boolean } | null>(null);

  const pan = useMemo(() => {
    const finish = () => {
      const d = drag.current;
      drag.current = null;
      if (!d) return;
      if (!d.moved) {
        const { frame: f, size: s } = live.current;
        const tapped = tapCrop(d.point, d.start, f, minCropSize(s, f));
        if (tapped) { setBox(tapped); live.current.onChange(tapped); return; }
      }
      if (d.last === d.start) return;
      // 손끝 오차만큼만 움직였으면 사진 전체로 되돌린다 — 화면의 상자와 실제로 보내는 영역을 맞춘다
      const next = isFullCrop(d.last) ? FULL_CROP : d.last;
      setBox(next);
      live.current.onChange(next);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !live.current.disabled,
      onMoveShouldSetPanResponder: () => !live.current.disabled,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const { locationX, locationY } = e.nativeEvent;
        const { box: start, frame: f } = live.current;
        const point = { x: locationX, y: locationY };
        drag.current = { grip: hitCrop(point, start, f), point, start, last: start, moved: false };
      },
      onPanResponderMove: (_e, g) => {
        const d = drag.current;
        if (!d) return;
        if (Math.hypot(g.dx, g.dy) > CROP_TAP_SLOP) d.moved = true;
        if (!d.grip) return;
        const { frame: f, size: s } = live.current;
        d.last = dragCrop(d.start, d.grip, g.dx, g.dy, f, minCropSize(s, f));
        setBox(d.last);
      },
      onPanResponderRelease: finish,
      // 시스템이 터치를 가져가면(알림 등) 누른 것으로 보지 않는다
      onPanResponderTerminate: () => { if (drag.current) drag.current.moved = true; finish(); },
    });
  }, []);

  // 사진 왼쪽 위를 기준으로 한 상자 위치
  const full = isFullCrop(box);
  const l = box.x * frame.width;
  const t = box.y * frame.height;
  const w = box.w * frame.width;
  const h = box.h * frame.height;
  const dim: ViewStyle = { position: 'absolute', backgroundColor: DIM };
  const corner: ViewStyle = { position: 'absolute', width: CORNER, height: CORNER, borderColor: C.accent };
  const edge: ViewStyle = { position: 'absolute', backgroundColor: C.accent, borderRadius: 2 };

  return (
    <View
      {...pan.panHandlers}
      accessible
      accessibilityRole="image"
      accessibilityLabel={tr('Photo to scan', '스캔할 사진')}
      accessibilityValue={{ text: isFullCrop(box) ? tr('Whole photo selected', '사진 전체 선택됨') : tr('Part of the photo selected', '사진 일부 선택됨') }}
      accessibilityHint={tr('Tap a label to select it, then drag the corners to adjust. You can also scan the whole photo with the button below.', '라벨을 누르면 선택돼요. 모서리를 끌어 맞출 수 있고, 아래 버튼으로 사진 전체를 스캔할 수도 있어요.')}
      style={[StyleSheet.absoluteFill, WEB_DRAG]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setArea((cur) => (cur.width === width && cur.height === height ? cur : { width, height }));
      }}
    >
      {frame.width > 0 && (
        // 자식이 터치를 받으면 locationX 기준이 바뀌므로 터치는 모두 바깥 View 가 받는다
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <View style={{ position: 'absolute', left: frame.x, top: frame.y, width: frame.width, height: frame.height, borderRadius: RADIUS, overflow: 'hidden' }}>
            <Image source={{ uri }} resizeMode="stretch" resizeMethod="resize" style={{ width: frame.width, height: frame.height }} />
            <View style={[dim, { left: 0, right: 0, top: 0, height: t }]} />
            <View style={[dim, { left: 0, right: 0, top: t + h, bottom: 0 }]} />
            <View style={[dim, { left: 0, top: t, width: l, height: h }]} />
            <View style={[dim, { left: l + w, right: 0, top: t, height: h }]} />
          </View>
          {/* 사진 전체일 때도 모서리를 그려 끌 수 있다는 것을 알린다 */}
          <View style={{ position: 'absolute', left: frame.x + l, top: frame.y + t, width: w, height: h, borderWidth: 1, borderColor: C.accent, borderRadius: full ? RADIUS : 8 }}>
            <View style={[corner, { top: -1, left: -1, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: full ? RADIUS : 8 }]} />
            <View style={[corner, { top: -1, right: -1, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: full ? RADIUS : 8 }]} />
            <View style={[corner, { bottom: -1, left: -1, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: full ? RADIUS : 8 }]} />
            <View style={[corner, { bottom: -1, right: -1, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: full ? RADIUS : 8 }]} />
            {/* 변 가운데 손잡이 — 작은 상자에서는 모서리와 겹치지 않게 뺀다 */}
            {w > 96 && <View style={[edge, { top: -1, left: (w - EDGE) / 2 - 1, width: EDGE, height: 4 }]} />}
            {w > 96 && <View style={[edge, { bottom: -1, left: (w - EDGE) / 2 - 1, width: EDGE, height: 4 }]} />}
            {h > 96 && <View style={[edge, { left: -1, top: (h - EDGE) / 2 - 1, height: EDGE, width: 4 }]} />}
            {h > 96 && <View style={[edge, { right: -1, top: (h - EDGE) / 2 - 1, height: EDGE, width: 4 }]} />}
          </View>
          {full && !disabled && (
            <View style={{ position: 'absolute', left: 0, right: 0, top: frame.y + frame.height - 50, alignItems: 'center' }}>
              <T style={{ fontSize: 13, paddingVertical: 7, paddingHorizontal: 14, borderRadius: 17, overflow: 'hidden', backgroundColor: 'rgba(6,7,11,0.78)' }}>
                {tr('Tap the label you want to scan', '스캔할 병의 라벨을 눌러 주세요')}
              </T>
            </View>
          )}
        </View>
      )}
    </View>
  );
}
