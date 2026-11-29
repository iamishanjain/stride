import React from 'react';
import { PressableProps, StyleProp, TextStyle, View, ViewStyle } from 'react-native';
import { AnimatedPressable } from 'panelui-native';
import { createStyles, spacing, TOUCH, typeScale } from './theme';
import { Text } from './Text';
import { tap } from './motion';

const useStyles = createStyles((palette) => ({
  card: { borderRadius: 16, padding: spacing.md, backgroundColor: palette.surface, borderColor: palette.line, borderWidth: 1 },
  chip: { minHeight: 36, borderRadius: 999, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  chipActive: { backgroundColor: palette.text },
  chipInactive: { backgroundColor: palette.surfaceMuted },
  chipText: { ...typeScale.caption, fontWeight: '600' },
  chipTextActive: { color: palette.canvas },
  chipTextInactive: { color: palette.textMuted },
  metric: { minWidth: 0 },
  metricValue: { ...typeScale.stat, color: palette.text },
  metricValueAccent: { color: palette.accent },
  metricLabel: { ...typeScale.label, color: palette.textMuted, marginTop: 2 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 12 },
  sectionTitle: { ...typeScale.title, fontSize: 20, lineHeight: 26, color: palette.text },
  sectionAside: { ...typeScale.caption, color: palette.textMuted },
  screenHeading: { marginBottom: 20 },
  screenEyebrow: { ...typeScale.label, color: palette.accent, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 6 },
  screenTitle: { ...typeScale.title, fontSize: 30, lineHeight: 36, color: palette.text },
  screenSubtitle: { ...typeScale.body, color: palette.textMuted, marginTop: 4 },
  divider: { height: 1, backgroundColor: palette.line },
}));

/** Flat surface with a hairline border. No shadow: depth comes from contrast, not blur. */
export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles();
  return <View style={[styles.card, style]}>{children}</View>;
}

type PressableScaleProps = PressableProps & {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  scale?: number;
  /** Light haptic on press. Use on primary actions. */
  haptic?: boolean;
};

export function PressableScale({ children, style, scale = 0.97, haptic = false, onPress, ...props }: PressableScaleProps) {
  return (
    <AnimatedPressable
      {...props}
      onPress={(event) => {
        if (haptic) tap();
        onPress?.(event);
      }}
      pressScale={scale}
      style={style}
    >
      {children}
    </AnimatedPressable>
  );
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  const styles = useStyles();
  return (
    <PressableScale accessibilityRole="button" onPress={onPress} style={[styles.chip, active ? styles.chipActive : styles.chipInactive, { minHeight: TOUCH - 8 }]}>
      <Text style={[styles.chipText, active ? styles.chipTextActive : styles.chipTextInactive]}>{label}</Text>
    </PressableScale>
  );
}

export function Metric({ value, label, accent, valueStyle }: { value: string; label: string; accent?: boolean; valueStyle?: StyleProp<TextStyle> }) {
  const styles = useStyles();
  return (
    <View style={styles.metric}>
      <Text style={[styles.metricValue, accent && styles.metricValueAccent, valueStyle]}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

export function SectionTitle({ title, aside }: { title: string; aside?: string }) {
  const styles = useStyles();
  return (
    <View style={styles.sectionTitleRow}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {aside ? <Text style={styles.sectionAside}>{aside}</Text> : null}
    </View>
  );
}

export function ScreenHeading({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle: string }) {
  const styles = useStyles();
  return (
    <View style={styles.screenHeading}>
      <Text style={styles.screenEyebrow}>{eyebrow}</Text>
      <Text style={styles.screenTitle}>{title}</Text>
      <Text style={styles.screenSubtitle}>{subtitle}</Text>
    </View>
  );
}

export function Divider() {
  return <View style={useStyles().divider} />;
}
