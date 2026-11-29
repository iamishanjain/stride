import React from 'react';
import { Image, View } from 'react-native';
import { GoogleProfile } from '../../profile/types/profile.types';
import { createStyles } from '../../../ui/theme';
import { Text } from '../../../ui/Text';

const useStyles = createStyles((palette) => ({
  header: { minHeight: 64, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  greeting: { color: palette.textMuted, fontSize: 14, fontWeight: '500' },
  name: { color: palette.text, fontSize: 28, lineHeight: 34, fontWeight: '800', letterSpacing: -0.6 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarFallback: { width: 44, height: 44, borderRadius: 22, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: palette.textOnAccent, fontSize: 18, fontWeight: '700' },
}));

export function greetingFor(hour: number): string {
  if (hour < 5) return 'Up late';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function HomeHeader({ profile }: { profile: GoogleProfile | null }) {
  const styles = useStyles();
  const firstName = profile?.name?.split(' ')[0];
  return (
    <View style={styles.header}>
      <View>
        <Text style={styles.greeting}>{greetingFor(new Date().getHours())}</Text>
        <Text style={styles.name}>{firstName ?? 'Athlete'}</Text>
      </View>
      {profile?.photo ? (
        <Image source={{ uri: profile.photo }} style={styles.avatar} accessibilityLabel="Your profile photo" />
      ) : (
        <View style={styles.avatarFallback}><Text style={styles.avatarText}>{firstName?.charAt(0).toUpperCase() ?? 'S'}</Text></View>
      )}
    </View>
  );
}
