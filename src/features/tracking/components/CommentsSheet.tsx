import React from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Platform, TextInput, View } from 'react-native';
import { addComment, ActivityComment, deleteComment, getComments } from '../../../database/repositories/ActivityRepository';
import { createStyles, radii, TOUCH, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { PressableScale } from '../../../ui/UiComponents';

type Props = { activityId: string | null; title: string; onClose: () => void; onCountChange: (count: number) => void };

const useStyles = createStyles((palette) => ({
  backdrop: { flex: 1, backgroundColor: palette.overlay, justifyContent: 'flex-end' },
  sheet: { maxHeight: '75%', minHeight: 320, backgroundColor: palette.surface, borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl, paddingTop: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 8 },
  title: { color: palette.text, fontSize: 18, fontWeight: '700' },
  sub: { color: palette.textMuted, fontSize: 13 },
  close: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  empty: { color: palette.textMuted, fontSize: 15, textAlign: 'center', padding: 32 },
  row: { paddingHorizontal: 20, paddingVertical: 10, borderTopWidth: 1, borderTopColor: palette.line },
  body: { color: palette.text, fontSize: 15, lineHeight: 22 },
  when: { color: palette.textMuted, fontSize: 12, marginTop: 2 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, paddingBottom: 20, borderTopWidth: 1, borderTopColor: palette.line },
  input: { flex: 1, minHeight: TOUCH, maxHeight: 110, paddingHorizontal: 16, paddingVertical: 10, borderRadius: radii.lg, backgroundColor: palette.surfaceMuted, color: palette.text, fontSize: 15 },
  send: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center' },
  sendOff: { opacity: 0.4 },
}));

/** Private notes on an activity (stored on the device only). Long-press a note to delete it. */
export function CommentsSheet({ activityId, title, onClose, onCountChange }: Props) {
  const styles = useStyles();
  const { palette } = useTheme();
  const [comments, setComments] = React.useState<ActivityComment[]>([]);
  const [text, setText] = React.useState('');

  React.useEffect(() => {
    if (!activityId) return;
    let active = true;
    void getComments(activityId).then((rows) => { if (active) setComments(rows); }).catch(() => undefined);
    return () => { active = false; };
  }, [activityId]);

  const send = async () => {
    if (!activityId || !text.trim()) return;
    const created = await addComment(activityId, text).catch(() => null);
    if (!created) return;
    const next = [...comments, created];
    setComments(next);
    setText('');
    onCountChange(next.length);
  };
  const remove = async (id: string) => {
    await deleteComment(id).catch(() => undefined);
    const next = comments.filter((c) => c.id !== id);
    setComments(next);
    onCountChange(next.length);
  };

  return (
    <Modal visible={activityId != null} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}><Text style={styles.title}>Notes</Text><Text style={styles.sub} numberOfLines={1}>{title} · only you can see these</Text></View>
            <PressableScale accessibilityRole="button" accessibilityLabel="Close notes" onPress={onClose} style={styles.close}><Icon name="close" size={22} color={palette.text} /></PressableScale>
          </View>
          <FlatList
            data={comments}
            keyExtractor={(item) => item.id}
            ListEmptyComponent={<Text style={styles.empty}>No notes yet. How did it feel?</Text>}
            renderItem={({ item }) => (
              <PressableScale accessibilityLabel={`Note: ${item.body}. Long press to delete.`} onLongPress={() => void remove(item.id)} style={styles.row}>
                <Text style={styles.body}>{item.body}</Text>
                <Text style={styles.when}>{new Date(item.createdAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</Text>
              </PressableScale>
            )}
          />
          <View style={styles.inputRow}>
            <TextInput value={text} onChangeText={setText} placeholder="Add a note" placeholderTextColor={palette.textMuted} style={styles.input} multiline maxLength={500} accessibilityLabel="Note text" />
            <PressableScale accessibilityRole="button" accessibilityLabel="Add note" disabled={!text.trim()} onPress={() => void send()} style={[styles.send, !text.trim() && styles.sendOff]}>
              <Icon name="arrow-up-right" size={20} color={palette.textOnAccent} strokeWidth={2.4} />
            </PressableScale>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
