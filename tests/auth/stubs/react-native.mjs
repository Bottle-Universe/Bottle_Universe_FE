// 테스트용 react-native 스텁 — 순수 함수 테스트(Platform/BackHandler/Linking) + React 19 화면 렌더링 테스트 지원
import React from 'react';

export const Platform = { OS: 'android' };
export const Alert = { alert() {} };
export const BackHandler = { addEventListener: () => ({ remove() {} }) };
export const ToastAndroid = { SHORT: 0, show() {} };
// 앱이 앞에 있는지(active) 배경에 있는지. __set 으로 바꾸면 듣는 쪽에 알린다
const appListeners = new Set();
export const AppState = {
  currentState: 'active',
  addEventListener: (_type, fn) => { appListeners.add(fn); return { remove: () => { appListeners.delete(fn); } }; },
  __set: (state) => { AppState.currentState = state; [...appListeners].forEach((fn) => fn(state)); },
};
export const shared = []; // Share.share 로 내보낸 것
export const Share = { share: async (content) => { shared.push(content); return { action: 'sharedAction' }; } };
export const openedLinkingUrls = [];
export const Linking = {
  openURL: async (url) => { openedLinkingUrls.push(url); },
  __reset: () => { openedLinkingUrls.length = 0; },
};

const host = (tag) => React.forwardRef(function RNStub({ children, ...rest }, ref) {
  return React.createElement(tag, { ref, 'data-rn': rest.accessibilityLabel || undefined }, children);
});

export const View = host('div');
export const KeyboardAvoidingView = host('div');
export const FlatList = ({ data = [], renderItem, ListHeaderComponent, ListEmptyComponent, ListFooterComponent }) =>
  React.createElement(
    'div',
    null,
    typeof ListHeaderComponent === 'function' ? ListHeaderComponent() : ListHeaderComponent,
    data.length
      ? data.map((item, index) => React.createElement(React.Fragment, { key: item?.id ?? index }, renderItem?.({ item, index })))
      : (typeof ListEmptyComponent === 'function' ? ListEmptyComponent() : ListEmptyComponent),
    typeof ListFooterComponent === 'function' ? ListFooterComponent() : ListFooterComponent,
  );
export const ScrollView = React.forwardRef(function ScrollViewStub({ children }, ref) {
  React.useImperativeHandle(ref, () => ({ scrollTo() {} }));
  return React.createElement('div', null, children);
});
export const Text = host('span');
export const Switch = () => null;
export const TextInput = React.forwardRef(function TextInputStub({ value }, ref) {
  return React.createElement('input', { ref, defaultValue: value ?? '' });
});
export const Image = Object.assign(host('img'), { getSize: (_u, ok) => ok?.(100, 100), prefetch: async () => true });
export const ActivityIndicator = () => React.createElement('span', null);
export const Modal = ({ visible, children }) => (visible ? React.createElement('div', null, children) : null);
export const Pressable = React.forwardRef(function PressableStub({ children, onPress, disabled, accessibilityLabel }, ref) {
  const rendered = typeof children === 'function' ? children({ pressed: false }) : children;
  return React.createElement('button', { ref, onClick: disabled ? undefined : onPress, 'aria-label': accessibilityLabel }, rendered);
});

class AnimatedValue {
  constructor(v) { this._v = v; }
  setValue(v) { this._v = v; }
  stopAnimation() {}
  interpolate() { return new AnimatedValue(this._v); }
}
export const Animated = {
  Value: AnimatedValue,
  View,
  Text,
  timing: () => ({ start: (cb) => cb?.({ finished: true }), stop: () => {} }),
  spring: () => ({ start: (cb) => cb?.({ finished: true }), stop: () => {} }),
  parallel: (all) => ({ start: (cb) => { let left = all.length; if (!left) cb?.({ finished: true }); all.forEach((a) => a.start((r) => { if (!--left) cb?.(r); })); }, stop: () => all.forEach((a) => a.stop()) }), // 저마다 시작하고, 다 끝나야 끝난다
  sequence: () => ({ start: (cb) => cb?.({ finished: true }), stop: () => {} }),
  loop: () => ({ start: () => {}, stop: () => {} }),
  delay: () => ({ start: (cb) => cb?.({ finished: true }), stop: () => {} }),
  multiply: () => 0,
  add: () => 0,
  subtract: () => 0,
  createAnimatedComponent: (C) => C,
};
export const Easing = {
  bezier: () => (t) => t,
  in: (f) => f,
  out: (f) => f,
  inOut: (f) => f,
  ease: (t) => t,
  linear: (t) => t,
  quad: (t) => t,
  cubic: (t) => t,
  sin: (t) => t,
};
export const LayoutAnimation = {
  configureNext() {},
  Types: { spring: 'spring', linear: 'linear', easeInEaseOut: 'easeInEaseOut', easeIn: 'easeIn', easeOut: 'easeOut', keyboard: 'keyboard' },
  Properties: { opacity: 'opacity', scaleX: 'scaleX', scaleY: 'scaleY', scaleXY: 'scaleXY' },
  Presets: {},
};
export const StyleSheet = {
  create: (s) => s,
  absoluteFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  hairlineWidth: 1,
};
// 동작 줄이기는 켜져 있는 것으로 시작한다. __set 으로 바꾸면 듣는 쪽에 알린다
const motionListeners = new Set();
export const AccessibilityInfo = {
  isReduceMotionEnabled: async () => true,
  addEventListener: (type, fn) => { if (type === 'reduceMotionChanged') motionListeners.add(fn); return { remove: () => { motionListeners.delete(fn); } }; },
  __set: (reduced) => { [...motionListeners].forEach((fn) => fn(reduced)); },
};
export const useWindowDimensions = () => ({ width: 390, height: 844, scale: 3, fontScale: 1 });
export const Dimensions = { get: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }) };
export const PixelRatio = { get: () => 3, roundToNearestPixel: (n) => Math.round(n * 3) / 3 };
// 넘긴 핸들러를 그대로 panHandlers 로 돌려줘 테스트가 끌기 이벤트를 직접 부를 수 있게 한다
export const PanResponder = { create: (config) => ({ panHandlers: config }) };
export const Keyboard = { dismiss() {}, addListener: () => ({ remove() {} }) };
