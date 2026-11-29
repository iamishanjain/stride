import React from 'react';
import { SafeAreaView, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { BottomNavigation } from './BottomNavigation';
import { AppTab } from './tabs.types';
import { createStyles, useTheme } from '../../ui/theme';

type Props = {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  children: React.ReactNode;
};

const useStyles = createStyles((palette) => ({
  safe: { flex: 1, backgroundColor: palette.canvas },
  content: { flex: 1 },
}));

export function AppNavigation({ activeTab, onTabChange, children }: Props) {
  const styles = useStyles();
  const { isDark } = useTheme();
  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <View style={styles.content}>{children}</View>
      <BottomNavigation activeTab={activeTab} onChange={onTabChange} />
    </SafeAreaView>
  );
}
