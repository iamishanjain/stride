import React, { useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { PanelUIProvider, useThemeMode } from 'panelui-native';

/** PanelUI follows the system colour scheme, like the rest of Stride's tokens. */
function FollowSystemTheme({ children }: { children: React.ReactNode }) {
  const { setMode } = useThemeMode();
  const scheme = useColorScheme();

  useEffect(() => {
    setMode(scheme === 'dark' ? 'dark' : 'light');
  }, [scheme, setMode]);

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
