import React from 'react';
import { Image, View } from 'react-native';
import { Activity } from '../types/tracking.types';
import { GoogleProfile } from '../../profile/types/profile.types';
import { activityTitle, describeActivity } from '../services/ActivityFormat';
import { createStyles, radii, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { PressableScale } from '../../../ui/UiComponents';
import { RouteThumbnail } from '../../../ui/RouteThumbnail';

type Props = { activity: Activity; profile: GoogleProfile | null; onPress: () => void };

const useStyles = createStyles((palette) => ({
  card: { backgroundColor: palette.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: palette.line, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, paddingBottom: 12, gap: 12 },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  avatarFallback: { width: 40, height: 40, borderRadius: 20, backgroundColor: palette.accentSoft, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: palette.accent, fontSize: 16, fontWeight: '700' },
  who: { flex: 1 },
  name: { color: palette.text, fontSize: 15, fontWeight: '600' },
  when: { color: palette.textMuted, fontSize: 13, marginTop: 1 },
  typeBadge: { width: 32, height: 32, borderRadius: 16, backgroundColor: palette.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
  title: { color: palette.text, fontSize: 20, lineHeight: 26, fontWeight: '700', letterSpacing: -0.3, paddingHorizontal: 16 },
  stats: { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 },
  stat: { flex: 1 },
  label: { color: palette.textMuted, fontSize: 12, fontWeight: '500' },
  value: { color: palette.text, fontSize: 20, lineHeight: 26, fontWeight: '700', marginTop: 2 },
  unit: { color: palette.textMuted, fontSize: 13, fontWeight: '500' },
  map: { height: 132, backgroundColor: palette.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
}));

export function ActivityCard({ activity, profile, onPress }: Props) {
  const styles = useStyles();
  const { palette } = useTheme();
  const headline = describeActivity(activity);
  const date = new Date(activity.startedAt);
  const title = activityTitle(activity);
  const [mapWidth, setMapWidth] = React.useState(0);
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${(activity.distanceMeters / 1000).toFixed(2)} kilometres, ${date.toLocaleDateString()}`}
      onPress={onPress}
      style={styles.card}
      scale={0.985}
    >
      <View style={styles.header}>
        {profile?.photo ? (
          <Image source={{ uri: profile.photo }} style={styles.avatar} />
        ) : (
          <View style={styles.avatarFallback}><Text style={styles.avatarText}>{profile?.name?.charAt(0).toUpperCase() ?? 'S'}</Text></View>
        )}
        <View style={styles.who}>
          <Text style={styles.name}>{profile?.name ?? 'You'}</Text>
          <Text style={styles.when}>{date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · {date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</Text>
        </View>
        <View style={styles.typeBadge}><Icon name={headline.type.icon} size={18} color={palette.textMuted} /></View>
      </View>
      <Text style={styles.title} numberOfLines={1}>{title}</Text>
      <View style={styles.stats}>
        <View style={styles.stat}><Text style={styles.label}>Distance</Text><Text style={styles.value}>{(activity.distanceMeters / 1000).toFixed(2)} <Text style={styles.unit}>km</Text></Text></View>
        <View style={styles.stat}><Text style={styles.label}>{headline.primary.label}</Text><Text style={styles.value}>{headline.primary.value} <Text style={styles.unit}>{headline.primary.unit}</Text></Text></View>
        <View style={styles.stat}><Text style={styles.label}>{headline.time.label}</Text><Text style={styles.value}>{headline.time.value}</Text></View>
      </View>
      <View style={styles.map} onLayout={(event) => setMapWidth(event.nativeEvent.layout.width)}>
        {mapWidth > 0 && activity.points.length > 1
          ? <RouteThumbnail points={activity.points} width={mapWidth} height={132} color={palette.accent} padding={20} />
          : <Icon name="map" size={22} color={palette.textMuted} />}
      </View>
    </PressableScale>
  );
}
