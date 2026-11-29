import React from 'react';
import { BackHandler } from 'react-native';
import { Activity } from '../features/tracking/types/tracking.types';
import { useAppInitialization } from './hooks/useAppInitialization';
import { useActivities } from '../features/activities/hooks/useActivities';
import { useActivityTotals } from '../features/activities/hooks/useActivityStats';
import { useProfile } from '../features/profile/hooks/useProfile';
import { useRunCountdown } from '../features/countdown/hooks/useRunCountdown';
import { RunCountdownOverlay } from '../features/countdown/components/RunCountdownOverlay';
import { AppNavigation } from './navigation/AppNavigation';
import { AppTab } from './navigation/tabs.types';
import { HomeScreen } from '../features/home/screens/HomeScreen';
import { MapScreen } from '../features/tracking/screens/MapScreen';
import { RecordScreen } from '../features/tracking/screens/RecordScreen';
import { ActivityFeedScreen } from '../features/activities/screens/ActivityFeedScreen';
import { ActivityDetailScreen } from '../features/activities/screens/ActivityDetailScreen';
import { ProfileScreen } from '../features/profile/screens/ProfileScreen';
import { getActivityFeedService } from '../features/activities/services/ActivityFeedService';
import { NO_FILTERS } from '../features/activities/types/feedQuery';
import { UndoToast } from '../features/activities/components/UndoToast';
import { activityTitle } from '../features/tracking/services/ActivityFormat';
import { deleteActivity } from '../database/repositories/ActivityRepository';
import { useDataVersion, useRefreshKey } from '../features/activities/state/dataVersion';
import { useAchievements } from '../features/achievements/useAchievements';
import { RecordsScreen } from '../features/achievements/RecordsScreen';
import { OnboardingScreen } from '../features/settings/OnboardingScreen';
import { SettingsScreen } from '../features/settings/SettingsScreen';
import { useSettingsStore } from '../features/settings/settingsStore';
import { getAppBackAction } from './navigation/backNavigation';

export function AppContent() {
  useAppInitialization();
  const [activeTab, setActiveTab] = React.useState<AppTab>('Home');
  const [selectedActivity, setSelectedActivity] = React.useState<Activity | null>(null);
  const [openInShare, setOpenInShare] = React.useState(false);
  const [showRecords, setShowRecords] = React.useState(false);
  const [showSettings, setShowSettings] = React.useState(false);
  const loadSettings = useSettingsStore((state) => state.load);
  const settingsLoaded = useSettingsStore((state) => state.loaded);
  const onboardingDone = useSettingsStore((state) => state.onboardingDone);
  // Development harness (web screenshots) can skip onboarding with window.__STRIDE_SKIP_ONBOARDING__.
  const skipOnboarding = __DEV__ && typeof window !== 'undefined' && (window as unknown as { __STRIDE_SKIP_ONBOARDING__?: boolean }).__STRIDE_SKIP_ONBOARDING__ === true;
  const units = useSettingsStore((state) => state.units);
  React.useEffect(() => { void loadSettings(); }, [loadSettings]);
  const achievements = useAchievements();

  // Deleting is reversible for a few seconds: the card is hidden at once and only really deleted when the time is up.
  const [pendingDelete, setPendingDelete] = React.useState<Activity | null>(null);
  const deleteTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const bump = useDataVersion((state) => state.bump);
  const commitDelete = React.useCallback((activity: Activity) => {
    void deleteActivity(activity.id).catch(() => undefined).finally(bump);
  }, [bump]);
  const requestDelete = (activity: Activity) => {
    if (pendingDelete) { if (deleteTimer.current) clearTimeout(deleteTimer.current); commitDelete(pendingDelete); }
    setPendingDelete(activity);
    deleteTimer.current = setTimeout(() => { commitDelete(activity); setPendingDelete(null); }, 5000);
  };
  const undoDelete = () => {
    if (deleteTimer.current) clearTimeout(deleteTimer.current);
    setPendingDelete(null);
  };
  const dataKey = useRefreshKey();
  const { activities: allActivities, loading, refreshing, refresh } = useActivities(dataKey);
  const hiddenIds = React.useMemo(() => (pendingDelete ? [pendingDelete.id] : []), [pendingDelete]);
  const activities = React.useMemo(() => allActivities.filter((a) => a.id !== pendingDelete?.id), [allActivities, pendingDelete]);
  const totalsByType = useActivityTotals();
  const totals = totalsByType.running;
  const rideTotals = totalsByType.ride;
  const { profile, updateProfile } = useProfile();
  const countdown = useRunCountdown();

  React.useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showSettings) { setShowSettings(false); return true; }
      if (showRecords) { setShowRecords(false); return true; }
      const action = getAppBackAction(activeTab, selectedActivity !== null);
      if (action === 'close-activity') {
        setSelectedActivity(null);
        setOpenInShare(false);
        return true;
      }
      if (action === 'home') {
        setActiveTab('Home');
        return true;
      }
      return false;
    });

    return () => subscription.remove();
  }, [activeTab, selectedActivity, showSettings, showRecords]);

  // Exact lookups go to the data layer too (the in-memory list only holds the newest activities).
  const openById = async (id: string) => {
    const page = await getActivityFeedService().query({ ...NO_FILTERS, ids: [id], limit: 1, offset: 0 }).catch(() => null);
    if (page?.items[0]) open(page.items[0]);
  };
  const openDay = async (date: string) => {
    const page = await getActivityFeedService().query({ ...NO_FILTERS, localDate: date, limit: 1, offset: 0 }).catch(() => null);
    if (page?.items[0]) open(page.items[0]);
  };
  const open = (activity: Activity) => { setOpenInShare(false); setSelectedActivity(activity); };
  const share = (activity: Activity) => { setOpenInShare(true); setSelectedActivity(activity); };

  if (selectedActivity) {
    return <ActivityDetailScreen activity={selectedActivity} profile={profile} initialSharing={openInShare} onBack={() => { setSelectedActivity(null); setOpenInShare(false); }} />;
  }
  if (settingsLoaded && !onboardingDone && !skipOnboarding) return <OnboardingScreen onFinish={() => undefined} />;
  if (showSettings) return <SettingsScreen onBack={() => setShowSettings(false)} />;
  if (showRecords) {
    return <RecordsScreen onBack={() => setShowRecords(false)} onSelect={(id) => { setShowRecords(false); void openById(id); }} />;
  }

  let screen: React.ReactNode;
  switch (activeTab) {
    case 'Map':
      screen = <MapScreen />;
      break;
    case 'Record':
      screen = <RecordScreen onStart={countdown.begin} />;
      break;
    case 'Feed':
      screen = <ActivityFeedScreen hiddenIds={hiddenIds} profile={profile} totals={totals} rideTotals={rideTotals} achievements={achievements} onSelect={open} onShare={share} onDelete={requestDelete} />;
      break;
    case 'Profile':
      screen = <ProfileScreen profile={profile} onProfile={updateProfile} totals={totals} rideTotals={rideTotals} onOpenRecords={() => setShowRecords(true)} onOpenSettings={() => setShowSettings(true)} onOpenDay={openDay} />;
      break;
    default:
      screen = (
        <HomeScreen
          profile={profile}
          activities={activities}
          totals={totals}
          rideTotals={rideTotals}
          loading={loading}
          refreshing={refreshing}
          onRefresh={refresh}
          achievements={achievements}
          onSelectActivity={open}
          onShareActivity={share}
          onSeeAll={() => setActiveTab('Feed')}
          onOpenSettings={() => setShowSettings(true)}
          onStartRun={() => setActiveTab('Record')}
        />
      );
  }

  return (
    <AppNavigation activeTab={activeTab} onTabChange={setActiveTab}>
      {/* Changing units remounts the screen so every formatted number is redrawn. */}
      <React.Fragment key={units}>{screen}</React.Fragment>
      <UndoToast message={pendingDelete ? `Deleted ${activityTitle(pendingDelete)}` : null} onUndo={undoDelete} />
      {countdown.target != null && <RunCountdownOverlay target={countdown.target} onComplete={countdown.complete} />}
    </AppNavigation>
  );
}
