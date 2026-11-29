import React from 'react';
import { SafeAreaView, ScrollView, View, useWindowDimensions } from 'react-native';
import { useTrackingStore } from '../tracking/state/trackingStore';
import { requestLocationAccess } from '../tracking/services/LocationAccess';
import { useSettingsStore } from './settingsStore';
import { createStyles, radii, useTheme } from '../../ui/theme';
import { Text } from '../../ui/Text';
import { Icon, IconName } from '../../ui/Icon';
import { Chip, PressableScale } from '../../ui/UiComponents';
import { tap } from '../../ui/motion';

const useStyles = createStyles((palette) => ({
  safe: { flex: 1, backgroundColor: palette.canvas },
  page: { flex: 1, paddingHorizontal: 28, justifyContent: 'center', gap: 16 },
  badge: { width: 72, height: 72, borderRadius: 36, backgroundColor: palette.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  title: { color: palette.text, fontSize: 32, lineHeight: 38, fontWeight: '800', letterSpacing: -0.9 },
  body: { color: palette.textMuted, fontSize: 17, lineHeight: 25 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  label: { color: palette.text, fontSize: 15, fontWeight: '700', marginTop: 8 },
  footer: { padding: 20, gap: 14 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: palette.line },
  dotActive: { width: 24, backgroundColor: palette.accent },
  primary: { minHeight: 56, borderRadius: radii.pill, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: palette.textOnAccent, fontSize: 16, fontWeight: '700' },
  skip: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  skipText: { color: palette.textMuted, fontSize: 15, fontWeight: '600' },
}));

function Page({ width, icon, title, body, children }: { width: number; icon: IconName; title: string; body: string; children?: React.ReactNode }) {
  const styles = useStyles();
  const { palette } = useTheme();
  return (
    <View style={[styles.page, { width }]}>
      <View style={styles.badge}><Icon name={icon} size={34} color={palette.accent} strokeWidth={2} /></View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
      {children}
    </View>
  );
}

/** Three short screens on first launch: what Stride does, why it needs location, and units plus a first goal. */
export function OnboardingScreen({ onFinish }: { onFinish: () => void }) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const settings = useSettingsStore();
  const locationStatus = useTrackingStore((state) => state.locationStatus);
  const pager = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [page, setPage] = React.useState(0);
  const go = (next: number) => { tap(); pager.current?.scrollTo({ x: next * width, animated: true }); setPage(next); };
  const finish = () => { settings.update({ onboardingDone: true }); onFinish(); };
  const goal = settings.goals.running;

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false} scrollEnabled onMomentumScrollEnd={(event) => setPage(Math.round(event.nativeEvent.contentOffset.x / width))} style={{ flex: 1 }}>
        <Page width={width} icon="run" title="Track every run and ride" body="Distance, pace and speed you can trust, a route on the map, and a share card you will want to post." />
        <Page width={width} icon="locate" title="Your location, only while you use it" body="Stride centres the map on you and records your route while the app is open. It is never sold or shared.">
          {locationStatus !== 'granted' && (
            <PressableScale accessibilityRole="button" haptic style={styles.primary} onPress={() => void requestLocationAccess()}><Text style={styles.primaryText}>Enable location</Text></PressableScale>
          )}
          {locationStatus === 'granted' && <Text style={styles.label}>Location is on. You are all set.</Text>}
        </Page>
        <Page width={width} icon="trophy" title="Make it yours" body="Pick your units and, if you like, a weekly goal. You can change both any time in Settings.">
          <Text style={styles.label}>Units</Text>
          <View style={styles.chips}>
            <Chip label="Kilometres" active={settings.units === 'metric'} onPress={() => settings.update({ units: 'metric' })} />
            <Chip label="Miles" active={settings.units === 'imperial'} onPress={() => settings.update({ units: 'imperial' })} />
          </View>
          <Text style={styles.label}>Weekly running goal</Text>
          <View style={styles.chips}>
            <Chip label="None" active={goal == null} onPress={() => settings.setGoal('running', null)} />
            {[10, 20, 30].map((km) => {
              const target = settings.units === 'imperial' ? Math.round(km / 1.609) : km;
              return <Chip key={km} label={`${target} ${settings.units === 'imperial' ? 'mi' : 'km'}`} active={goal?.metric === 'distance' && goal.target === target} onPress={() => settings.setGoal('running', { metric: 'distance', target })} />;
            })}
          </View>
        </Page>
      </ScrollView>
      <View style={styles.footer}>
        <View style={styles.dots}>{[0, 1, 2].map((i) => <View key={i} style={[styles.dot, i === page && styles.dotActive]} />)}</View>
        <PressableScale accessibilityRole="button" haptic style={styles.primary} onPress={() => (page < 2 ? go(page + 1) : finish())}>
          <Text style={styles.primaryText}>{page < 2 ? 'Continue' : 'Get started'}</Text>
        </PressableScale>
        {page < 2 && <PressableScale accessibilityRole="button" style={styles.skip} onPress={finish}><Text style={styles.skipText}>Skip</Text></PressableScale>}
      </View>
    </SafeAreaView>
  );
}
