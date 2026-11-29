import React from 'react';
import { SafeAreaView, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { ActivityDetail } from '../../tracking/components/ActivityDetail';
import { Activity } from '../../tracking/types/tracking.types';
import { GoogleProfile } from '../../profile/types/profile.types';
import { ShareStudioScreen } from '../../share/screens/ShareStudioScreen';
import { useActivityDetail } from '../hooks/useActivityDetail';
import { createStyles } from '../../../ui/theme';
import { Text } from '../../../ui/Text';

type Props = { activity: Activity; profile: GoogleProfile | null; onBack: () => void; initialSharing?: boolean };

export function ActivityDetailScreen({ activity, profile, onBack, initialSharing = false }: Props) {
  const styles = useStyles();
  const { routeActivity, loading } = useActivityDetail(activity);
  const [sharing, setSharing] = React.useState(initialSharing);
  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={styles.loading}>Loading route...</Text>
        </View>
      ) : (
        sharing
          ? <ShareStudioScreen activity={routeActivity} onClose={() => setSharing(false)} />
          : <ActivityDetail activity={routeActivity} profile={profile} onBack={onBack} onShare={() => setSharing(true)} />
      )}
    </SafeAreaView>
  );
}

const useStyles = createStyles((palette) => ({
  safe: { flex: 1, backgroundColor: palette.canvas },
  loading: { color: palette.textMuted },
}));
