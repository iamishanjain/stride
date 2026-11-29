import "./global.css";
import React from "react";
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold } from "@expo-google-fonts/inter";
import { AppProviders } from "./src/app/AppProviders";
import { AppContent } from "./src/app/AppContent";
import { Platform } from "react-native";
import { SharePreview } from "./src/features/share/dev/SharePreview";
import { CardsPreview, HelmetPreview, SummaryPreview } from "./src/features/achievements/dev/CardsPreview";
import "./src/features/tracking/services/BackgroundLocationTask";

export default function App() {
  const [fontsLoaded, fontError] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, Inter_800ExtraBold });
  // A failed font load falls back to the system font instead of blocking the app.
  if (!fontsLoaded && !fontError) return null;
  const preview = __DEV__ && Platform.OS === 'web' && typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('sharePreview') : null;
  const cards = __DEV__ && Platform.OS === 'web' && typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('cardsPreview');
  const summary = __DEV__ && Platform.OS === 'web' && typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('summaryPreview');
  const helmet = __DEV__ && Platform.OS === 'web' && typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('helmetPreview') : null;
  if (helmet) return <AppProviders><HelmetPreview kind={helmet} /></AppProviders>;
  if (summary) return <AppProviders><SummaryPreview /></AppProviders>;
  if (cards) return <AppProviders><CardsPreview /></AppProviders>;
  if (preview) return <AppProviders><SharePreview kind={preview} /></AppProviders>;
  return (
    <AppProviders>
      <AppContent />
    </AppProviders>
  );
}
