import "./global.css";
import React from "react";
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold } from "@expo-google-fonts/inter";
import { AppProviders } from "./src/app/AppProviders";
import { AppContent } from "./src/app/AppContent";
import { Platform } from "react-native";
import { SharePreview } from "./src/features/share/dev/SharePreview";
import "./src/features/tracking/services/BackgroundLocationTask";

export default function App() {
  const [fontsLoaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold });
  // A failed font load falls back to the system font instead of blocking the app.
  if (!fontsLoaded && !fontError) return null;
  const preview = __DEV__ && Platform.OS === 'web' && typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('sharePreview') : null;
  if (preview) return <AppProviders><SharePreview kind={preview} /></AppProviders>;
  return (
    <AppProviders>
      <AppContent />
    </AppProviders>
  );
}
