import React from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { createStyles, TOUCH, useTheme } from '../../ui/theme';
import { Text } from '../../ui/Text';
import { Icon, IconName } from '../../ui/Icon';
import { tap, useReducedMotion } from '../../ui/motion';
import { AppTab } from './tabs.types';

type Props = {
  activeTab: AppTab;
  onChange: (tab: AppTab) => void;
};

const tabs: AppTab[] = ['Home', 'Map', 'Record', 'Feed', 'Profile'];
const icons: Record<Exclude<AppTab, 'Record'>, IconName> = { Home: 'home', Map: 'map', Feed: 'list', Profile: 'user' };
const INDICATOR_WIDTH = 24;

const useStyles = createStyles((palette) => ({
  bar: { height: 72, backgroundColor: palette.surface, borderTopWidth: 1, borderTopColor: palette.line, flexDirection: 'row', alignItems: 'center' },
  tab: { flex: 1, height: 72, alignItems: 'center', justifyContent: 'center', gap: 4, minWidth: TOUCH },
  label: { fontSize: 11, lineHeight: 14, fontWeight: '600', color: palette.textMuted },
  labelActive: { color: palette.text },
  recordSlot: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  record: { width: 56, height: 56, borderRadius: 28, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center' },
  indicator: { position: 'absolute', top: 0, left: 0, width: INDICATOR_WIDTH, height: 3, borderBottomLeftRadius: 3, borderBottomRightRadius: 3, backgroundColor: palette.accent },
}));

export function BottomNavigation({ activeTab, onChange }: Props) {
  const styles = useStyles();
  const { palette } = useTheme();
  const reduce = useReducedMotion();
  const [width, setWidth] = React.useState(0);
  const slot = width / tabs.length;
  const index = tabs.indexOf(activeTab);
  const indicator = useAnimatedStyle(() => {
    const x = index * slot + (slot - INDICATOR_WIDTH) / 2;
    return {
      opacity: activeTab === 'Record' || slot === 0 ? 0 : 1,
      transform: [{ translateX: reduce ? x : withSpring(x, { damping: 18, stiffness: 220 }) }],
    };
  });

  return (
    <View style={styles.bar} onLayout={(event) => setWidth(event.nativeEvent.layout.width)} accessibilityRole="tablist">
      <Animated.View style={[styles.indicator, indicator]} />
      {tabs.map((tab) => {
        const active = activeTab === tab;
        const select = () => {
          if (tab !== activeTab) tap();
          onChange(tab);
        };
        if (tab === 'Record') {
          return (
            <View key={tab} style={styles.recordSlot}>
              <Pressable accessibilityRole="tab" accessibilityLabel="Record an activity" accessibilityState={{ selected: active }} onPress={select} style={styles.record}>
                <Icon name="plus" size={26} color={palette.textOnAccent} strokeWidth={2.4} />
              </Pressable>
            </View>
          );
        }
        return (
          <Pressable key={tab} accessibilityRole="tab" accessibilityLabel={tab} accessibilityState={{ selected: active }} onPress={select} style={styles.tab}>
            <Icon name={icons[tab]} size={24} color={active ? palette.text : palette.textMuted} strokeWidth={active ? 2.2 : 1.8} />
            <Text style={[styles.label, active && styles.labelActive]}>{tab}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
