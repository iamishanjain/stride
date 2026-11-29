import React from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import { createStyles, radii, TOUCH } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { PressableScale } from '../../../ui/UiComponents';
import { useReducedMotion } from '../../../ui/motion';

const useStyles = createStyles((palette) => ({
  wrap: { position: 'absolute', left: 16, right: 16, bottom: 88, zIndex: 50 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingLeft: 16, paddingRight: 4, borderRadius: radii.lg, backgroundColor: palette.text },
  text: { flex: 1, color: palette.canvas, fontSize: 14, fontWeight: '600' },
  undo: { minHeight: TOUCH, paddingHorizontal: 16, justifyContent: 'center' },
  undoText: { color: palette.accent, fontSize: 15, fontWeight: '800' },
}));

/** "Deleted · Undo", pinned above the tab bar while a delete is still reversible. */
export function UndoToast({ message, onUndo }: { message: string | null; onUndo: () => void }) {
  const styles = useStyles();
  const reduce = useReducedMotion();
  if (!message) return null;
  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <Animated.View key={message} entering={reduce ? undefined : FadeInDown.duration(200)} exiting={reduce ? undefined : FadeOut.duration(150)} style={styles.toast} accessibilityLiveRegion="polite">
        <Text style={styles.text} numberOfLines={1}>{message}</Text>
        <PressableScale accessibilityRole="button" accessibilityLabel="Undo delete" haptic onPress={onUndo} style={styles.undo}><Text style={styles.undoText}>Undo</Text></PressableScale>
      </Animated.View>
    </View>
  );
}
