import React from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { ACTIVITY_TYPE_LIST } from '../config/activityTypes';
import { ActivityTypeId } from '../types/tracking.types';
import { createStyles, radii, TOUCH, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { tap, useReducedMotion } from '../../../ui/motion';

type Props = { value: ActivityTypeId; onChange: (id: ActivityTypeId) => void };

const useStyles = createStyles((palette) => ({
  track: { flexDirection: 'row', backgroundColor: palette.surface, borderRadius: radii.pill, padding: 4, borderWidth: 1, borderColor: palette.line },
  pill: { position: 'absolute', top: 4, bottom: 4, left: 4, borderRadius: radii.pill, backgroundColor: palette.text },
  option: { flex: 1, minHeight: TOUCH - 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  label: { fontSize: 15, fontWeight: '600', color: palette.textMuted },
  labelActive: { color: palette.canvas },
}));

/** Segmented control with a sliding selection pill. */
export function ActivityTypePicker({ value, onChange }: Props) {
  const styles = useStyles();
  const { palette } = useTheme();
  const reduce = useReducedMotion();
  const [width, setWidth] = React.useState(0);
  const count = ACTIVITY_TYPE_LIST.length;
  const optionWidth = Math.max(0, (width - 8) / count);
  const index = Math.max(0, ACTIVITY_TYPE_LIST.findIndex((type) => type.id === value));
  const pill = useAnimatedStyle(() => ({
    width: optionWidth,
    transform: [{ translateX: reduce ? index * optionWidth : withSpring(index * optionWidth, { damping: 20, stiffness: 240 }) }],
  }));

  return (
    <View style={styles.track} onLayout={(event) => setWidth(event.nativeEvent.layout.width)} accessibilityRole="radiogroup" accessibilityLabel="Activity type">
      <Animated.View style={[styles.pill, pill]} />
      {ACTIVITY_TYPE_LIST.map((type) => {
        const selected = type.id === value;
        return (
          <Pressable
            key={type.id}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`${type.label}. ${type.tagline}`}
            onPress={() => { if (!selected) tap(); onChange(type.id); }}
            style={styles.option}
          >
            <Icon name={type.icon} size={20} color={selected ? palette.canvas : palette.textMuted} />
            <Text style={[styles.label, selected && styles.labelActive]}>{type.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
