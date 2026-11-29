import React from 'react';
import { Modal, View } from 'react-native';
import { createStyles, radii } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { PressableScale } from '../../../ui/UiComponents';

type Props = { visible: boolean; message: string; onAccept: () => void; onCancel: () => void };

/** One-time safety notice before the first ride. */
export function RideDisclaimer({ visible, message, onAccept, onCancel }: Props) {
  const styles = useStyles();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.sheet} accessibilityViewIsModal>
          <Text style={styles.title}>Ride safely</Text>
          <Text style={styles.body}>{message}</Text>
          <PressableScale accessibilityRole="button" style={styles.accept} onPress={onAccept}>
            <Text style={styles.acceptText}>I understand</Text>
          </PressableScale>
          <PressableScale accessibilityRole="button" style={styles.cancel} onPress={onCancel}>
            <Text style={styles.cancelText}>Not now</Text>
          </PressableScale>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = createStyles((palette) => ({
  backdrop: { flex: 1, backgroundColor: 'rgba(33,27,23,0.55)', justifyContent: 'center', padding: 24 },
  sheet: { backgroundColor: palette.surface, borderRadius: radii.lg, padding: 22 },
  title: { color: palette.text, fontSize: 24, fontWeight: '900' },
  body: { color: palette.textMuted, fontSize: 16, lineHeight: 24, marginTop: 10, marginBottom: 20 },
  accept: { height: 56, borderRadius: radii.pill, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center' },
  acceptText: { color: palette.surface, fontWeight: '900', fontSize: 16 },
  cancel: { height: 48, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  cancelText: { color: palette.textMuted, fontWeight: '800' },
}));
