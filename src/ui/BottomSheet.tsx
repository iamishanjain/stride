import React from 'react';
import { Pressable, View } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { createStyles, radii } from './theme';
import { tap, useReducedMotion } from './motion';

type Props = {
  /** Visible height when collapsed (handle + whatever must stay reachable). */
  collapsedHeight: number;
  /** Full sheet height. */
  expandedHeight: number;
  children: React.ReactNode;
  /** Start expanded. */
  initiallyExpanded?: boolean;
};

const useStyles = createStyles((palette) => ({
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: palette.surface, borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl, borderTopWidth: 1, borderColor: palette.line, overflow: 'hidden' },
  handleArea: { height: 28, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: palette.line },
}));

/**
 * Draggable bottom sheet with two snap points. The drag runs entirely on the UI thread; a quick flick
 * snaps by velocity. Tapping the handle toggles it, so the sheet never needs a gesture to operate.
 */
export function BottomSheet({ collapsedHeight, expandedHeight, children, initiallyExpanded = false }: Props) {
  const styles = useStyles();
  const reduce = useReducedMotion();
  const range = Math.max(0, expandedHeight - collapsedHeight);
  const offset = useSharedValue(initiallyExpanded ? 0 : range);
  const startOffset = useSharedValue(0);
  const [expanded, setExpanded] = React.useState(initiallyExpanded);

  const settle = React.useCallback((target: number) => {
    offset.set(reduce ? target : withSpring(target, { damping: 22, stiffness: 240 }));
    setExpanded(target === 0);
  }, [offset, reduce]);

  const pan = usePanGesture({
    onActivate: () => {
      'worklet';
      startOffset.set(offset.get());
    },
    onUpdate: (event) => {
      'worklet';
      offset.set(Math.min(range, Math.max(0, startOffset.get() + event.translationY)));
    },
    onDeactivate: (event) => {
      'worklet';
      const projected = offset.get() + event.velocityY * 0.15;
      const target = projected > range / 2 ? range : 0;
      offset.set(withSpring(target, { damping: 22, stiffness: 240 }));
      runOnJS(setExpanded)(target === 0);
    },
    onFinalize: () => {
      'worklet';
    },
  });

  const style = useAnimatedStyle(() => ({ transform: [{ translateY: offset.get() }] }));

  return (
    <Animated.View style={[styles.sheet, { height: expandedHeight }, style]}>
      <GestureDetector gesture={pan}>
        <View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={expanded ? 'Collapse stats' : 'Expand stats'}
            onPress={() => { tap(); settle(expanded ? range : 0); }}
            style={styles.handleArea}
          >
            <View style={styles.handle} />
          </Pressable>
        </View>
      </GestureDetector>
      {children}
    </Animated.View>
  );
}
