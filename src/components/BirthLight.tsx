import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { C } from '../theme/tokens';

// A small UI glint keeps the focal point visible while the first GL frame loads.
export default function BirthLight({ duration }: { duration: number }) {
  const time = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const animation = Animated.timing(time, { toValue: 1, duration, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [duration, time]);
  const fade = time.interpolate({ inputRange: [0, 0.18, 0.54, 1], outputRange: [0, 0.65, 1, 0] });
  const size = time.interpolate({ inputRange: [0, 0.45, 0.55, 1], outputRange: [0.1, 0.42, 1, 0.1] });
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { justifyContent: 'center', alignItems: 'center' }]}>
      <Animated.View style={{ opacity: fade, transform: [{ scale: size }] }}>
        <Svg width={84} height={84} viewBox="0 0 84 84">
          <Path fill={C.gold} d="M42 0 Q45 39 84 42 Q45 45 42 84 Q39 45 0 42 Q39 39 42 0" />
          <Path fill="white" d="M42 17 Q43 41 67 42 Q43 43 42 67 Q41 43 17 42 Q41 41 42 17" />
        </Svg>
      </Animated.View>
    </View>
  );
}
