import React from 'react';
import { Alert, Platform, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import { createStyles, radii, TOUCH } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { PressableScale } from '../../../ui/UiComponents';

const useStyles = createStyles((palette) => ({
  action: { width: 96, marginLeft: 8, borderRadius: radii.lg, backgroundColor: palette.danger, alignItems: 'center', justifyContent: 'center', gap: 4 },
  actionText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
}));

/** Asks before deleting. Native alert on devices, the browser confirm on web. */
export function confirmDelete(title: string, onConfirm: () => void): void {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.confirm(`Delete "${title}"? You can undo for a few seconds.`)) onConfirm();
    return;
  }
  Alert.alert('Delete activity?', `"${title}" will be removed. You can undo for a few seconds.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: onConfirm },
  ]);
}

/** Swipe a card left to reveal Delete. The row closes again if the user cancels the confirmation. */
export function SwipeToDelete({ title, onDelete, children }: { title: string; onDelete: () => void; children: React.ReactNode }) {
  const styles = useStyles();
  const ref = React.useRef<React.ComponentRef<typeof ReanimatedSwipeable>>(null);
  return (
    <ReanimatedSwipeable
      ref={ref}
      friction={2}
      rightThreshold={48}
      overshootRight={false}
      renderRightActions={() => (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`Delete ${title}`}
          style={[styles.action, { minHeight: TOUCH }]}
          onPress={() => confirmDelete(title, () => { ref.current?.close(); onDelete(); })}
        >
          <Icon name="trash" size={22} color="#FFFFFF" />
          <Text style={styles.actionText}>Delete</Text>
        </PressableScale>
      )}
    >
      <View>{children}</View>
    </ReanimatedSwipeable>
  );
}
