// PhotoCropper — 사진첩에서 고른 사진 위에 자르기 상자를 띄운다. 모서리·변을 끌어 크기를, 안쪽을 끌어 위치를 바꾼다.
// 앨범 기본 자르기(allowsEditing)는 iOS 에서 정사각형만 되어 세로로 긴 병·라벨에 맞지 않아 직접 그린다.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, PanResponder, Platform, StyleSheet, View, ViewStyle } from 'react-native';
import { C, paper } from '../theme/tokens';
import { CropBox, CropGrip, dragCrop, fitContain, FULL_CROP, hitCrop, isFullCrop, minCropSize, Size } from '../scan/crop';
import { tr } from '../i18n';

const PAD = 16; // 상자가 사진 끝에 붙어 있어도 모서리를 잡을 수 있게 두는 여백
const CORNER = 24;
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
  const drag = useRef<{ grip: CropGrip; start: CropBox; last: CropBox } | null>(null);

  const pan = useMemo(() => {
    const finish = () => {
      const d = drag.current;
      drag.current = null;
      if (!d || d.last === d.start) return;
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
        const grip = hitCrop({ x: locationX, y: locationY }, start, f);
        drag.current = grip ? { grip, start, last: start } : null;
      },
      onPanResponderMove: (_e, g) => {
        const d = drag.current;
        if (!d) return;
        const { frame: f, size: s } = live.current;
        d.last = dragCrop(d.start, d.grip, g.dx, g.dy, f, minCropSize(s, f));
        setBox(d.last);
      },
      onPanResponderRelease: finish,
      onPanResponderTerminate: finish,
    });
  }, []);

  const l = frame.x + box.x * frame.width;
  const t = frame.y + box.y * frame.height;
  const w = box.w * frame.width;
  const h = box.h * frame.height;
  const dim: ViewStyle = { position: 'absolute', backgroundColor: paper(72) };
  const corner: ViewStyle = { position: 'absolute', width: CORNER, height: CORNER, borderColor: C.accent };

  return (
    <View
      {...pan.panHandlers}
      accessible
      accessibilityRole="image"
      accessibilityLabel={tr('Photo to scan', '스캔할 사진')}
      accessibilityValue={{ text: isFullCrop(box) ? tr('Whole photo selected', '사진 전체 선택됨') : tr('Part of the photo selected', '사진 일부 선택됨') }}
      accessibilityHint={tr('Drag the corners to choose the area to scan. You can also scan the whole photo with the button below.', '모서리를 끌어 스캔할 부분을 정해요. 아래 버튼으로 사진 전체를 스캔할 수도 있어요.')}
      style={[StyleSheet.absoluteFill, WEB_DRAG]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setArea((cur) => (cur.width === width && cur.height === height ? cur : { width, height }));
      }}
    >
      {frame.width > 0 && (
        // 자식이 터치를 받으면 locationX 기준이 바뀌므로 터치는 모두 바깥 View 가 받는다
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Image
            source={{ uri }} resizeMode="stretch" resizeMethod="resize"
            style={{ position: 'absolute', left: frame.x, top: frame.y, width: frame.width, height: frame.height }}
          />
          <View style={[dim, { left: frame.x, top: frame.y, width: frame.width, height: t - frame.y }]} />
          <View style={[dim, { left: frame.x, top: t + h, width: frame.width, height: Math.max(0, frame.y + frame.height - t - h) }]} />
          <View style={[dim, { left: frame.x, top: t, width: l - frame.x, height: h }]} />
          <View style={[dim, { left: l + w, top: t, width: Math.max(0, frame.x + frame.width - l - w), height: h }]} />
          <View style={{ position: 'absolute', left: l, top: t, width: w, height: h, borderWidth: 1, borderColor: C.accent }}>
            <View style={[corner, { top: -2, left: -2, borderTopWidth: 4, borderLeftWidth: 4 }]} />
            <View style={[corner, { top: -2, right: -2, borderTopWidth: 4, borderRightWidth: 4 }]} />
            <View style={[corner, { bottom: -2, left: -2, borderBottomWidth: 4, borderLeftWidth: 4 }]} />
            <View style={[corner, { bottom: -2, right: -2, borderBottomWidth: 4, borderRightWidth: 4 }]} />
          </View>
        </View>
      )}
    </View>
  );
}
