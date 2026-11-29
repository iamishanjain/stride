import React from 'react';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import { StyleProp, ViewStyle } from 'react-native';

type Props = {
  children: React.ReactNode;
  /** Changing this resets position and scale. */
  resetKey: number;
  enabled?: boolean;
  style?: StyleProp<ViewStyle>;
  minScale?: number;
  maxScale?: number;
};

/** Drag with one finger, pinch to scale. Pure UI-thread: the JS thread is never involved while moving. */
export function Movable({ children, resetKey, enabled = true, style, minScale = 0.4, maxScale = 3 }: Props) {
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const scale = useSharedValue(1);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startScale = useSharedValue(1);

  React.useEffect(() => {
    tx.set(0);
    ty.set(0);
    scale.set(1);
  }, [resetKey, tx, ty, scale]);

  const pan = usePanGesture({
    enabled,
    onActivate: () => { 'worklet'; startX.set(tx.get()); startY.set(ty.get()); },
    onUpdate: (event) => { 'worklet'; tx.set(startX.get() + event.translationX); ty.set(startY.get() + event.translationY); },
  });
  const pinch = usePinchGesture({
    enabled,
    onActivate: () => { 'worklet'; startScale.set(scale.get()); },
    onUpdate: (event) => { 'worklet'; scale.set(Math.min(maxScale, Math.max(minScale, startScale.get() * event.scale))); },
  });
  const gesture = useSimultaneousGestures(pan, pinch);
  const animated = useAnimatedStyle(() => ({ transform: [{ translateX: tx.get() }, { translateY: ty.get() }, { scale: scale.get() }] }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[style, animated]}>{children}</Animated.View>
    </GestureDetector>
  );
}
