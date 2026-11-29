import React from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useReducedMotion } from './motion';

const COLORS = ['#F2530D', '#F2B63A', '#3DC27E', '#5B9BFF', '#FF6A2B', '#FFFFFF'];
const COUNT = 36;

/** Deterministic pseudo-random so a re-render never reshuffles the pieces. */
const rand = (seed: number) => { const x = Math.sin(seed * 9301 + 49297) * 233280; return x - Math.floor(x); };

function Piece({ index, width, height }: { index: number; width: number; height: number }) {
  const progress = useSharedValue(0);
  const startX = rand(index + 1) * width;
  const drift = (rand(index + 50) - 0.5) * 160;
  const spin = (rand(index + 99) - 0.5) * 900;
  const size = 6 + rand(index + 7) * 7;
  React.useEffect(() => {
    progress.set(withDelay(rand(index + 3) * 350, withTiming(1, { duration: 1800 + rand(index + 11) * 1200, easing: Easing.in(Easing.quad) })));
  }, [progress, index]);
  const style = useAnimatedStyle(() => ({
    opacity: 1 - Math.max(0, progress.get() - 0.7) / 0.3,
    transform: [{ translateX: startX + drift * progress.get() }, { translateY: -20 + progress.get() * (height + 40) }, { rotate: `${spin * progress.get()}deg` }],
  }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: size, height: size * 0.5, borderRadius: 1.5, backgroundColor: COLORS[index % COLORS.length] }, style]} />;
}

/** One burst of confetti, falling on the UI thread. Renders nothing under reduced motion. */
export function Confetti({ width, height }: { width: number; height: number }) {
  const reduce = useReducedMotion();
  if (reduce || width <= 0) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height, overflow: 'hidden' }}>
      {Array.from({ length: COUNT }, (_, i) => <Piece key={i} index={i} width={width} height={height} />)}
    </View>
  );
}
