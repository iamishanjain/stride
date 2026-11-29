import React, { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { PanelUIProvider, useThemeMode } from 'panelui-native';
import { useTheme } from '../ui/theme';

/** PanelUI follows the system colour scheme, like the rest of Stride's tokens. */
function FollowSystemTheme({ children }: { children: React.ReactNode }) {
  const { setMode } = useThemeMode();
  const { isDark } = useTheme();

  useEffect(() => {
    setMode(isDark ? 'dark' : 'light');
  }, [isDark, setMode]);

  return <>{children}</>;
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <PanelUIProvider>
        <FollowSystemTheme>{children}</FollowSystemTheme>
      </PanelUIProvider>
    </GestureHandlerRootView>
  );
}
