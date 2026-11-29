import React from 'react';
import { Image, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';

type Props = { uri: string; width: number; height: number; resetKey: number };

/** The user's photo, filling the canvas. Pan and pinch reposition and crop it; scale never drops below "cover". */
export function PhotoLayer({ uri, width, height, resetKey }: Props) {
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
  }, [uri, resetKey, tx, ty, scale]);

  const pan = usePanGesture({
    onActivate: () => { 'worklet'; startX.set(tx.get()); startY.set(ty.get()); },
    onUpdate: (event) => {
      'worklet';
      // Keep the photo covering the canvas: it may move by the overhang its scale creates.
      const maxX = (width * scale.get() - width) / 2;
      const maxY = (height * scale.get() - height) / 2;
      tx.set(Math.min(maxX, Math.max(-maxX, startX.get() + event.translationX)));
      ty.set(Math.min(maxY, Math.max(-maxY, startY.get() + event.translationY)));
    },
  });
  const pinch = usePinchGesture({
    onActivate: () => { 'worklet'; startScale.set(scale.get()); },
    onUpdate: (event) => { 'worklet'; scale.set(Math.min(5, Math.max(1, startScale.get() * event.scale))); },
  });
  const gesture = useSimultaneousGestures(pan, pinch);
  const animated = useAnimatedStyle(() => ({ transform: [{ translateX: tx.get() }, { translateY: ty.get() }, { scale: scale.get() }] }));

  return (
    <GestureDetector gesture={gesture}>
      <View style={{ position: 'absolute', left: 0, top: 0, width, height, overflow: 'hidden' }}>
        <Animated.View style={[{ width, height }, animated]}>
          <Image source={{ uri }} style={{ width, height }} resizeMode="cover" accessibilityLabel="Your photo. Drag to move, pinch to zoom." />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}
