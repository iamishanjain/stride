import React from 'react';
import { Image, Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring } from 'react-native-reanimated';
import { Activity } from '../types/tracking.types';
import { GoogleProfile } from '../../profile/types/profile.types';
import { Achievement, bannerFor } from '../../achievements/timeline';
import { relativeWhen } from '../../achievements/feedContext';
import { usePlaceName } from '../../achievements/PlaceService';
import { activityTitle, describeActivity } from '../services/ActivityFormat';
import { useUnits } from '../../settings/useUnits';
import { AchievementBanner } from './AchievementBanner';
import { CardMap } from './CardMap';
import { createStyles, radii, TOUCH, useTheme } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { Icon } from '../../../ui/Icon';
import { PressableScale } from '../../../ui/UiComponents';
import { CountUp, tap, useReducedMotion } from '../../../ui/motion';

export type CardActions = {
  onPress: () => void;
  onShare: () => void;
  onOpenComments: () => void;
  onToggleLike: (liked: boolean) => void;
  likedOverride?: boolean;
  commentCountOverride?: number;
};

type Props = CardActions & {
  activity: Activity;
  profile: GoogleProfile | null;
  achievements: Achievement[];
  prompt: string | null;
};

/** Cards animate their first appearance once per session; revisiting a card in the list shows it settled. */
const seen = new Set<string>();

const useStyles = createStyles((palette) => ({
  card: { backgroundColor: palette.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: palette.line, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, paddingBottom: 12, gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarFallback: { width: 44, height: 44, borderRadius: 22, backgroundColor: palette.accentSoft, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: palette.accent, fontSize: 17, fontWeight: '700' },
  who: { flex: 1 },
  name: { color: palette.text, fontSize: 16, fontWeight: '700' },
  when: { color: palette.textMuted, fontSize: 13, marginTop: 1 },
  where: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  whereText: { flex: 1, color: palette.textMuted, fontSize: 13 },
  title: { color: palette.text, fontSize: 24, lineHeight: 30, fontWeight: '800', letterSpacing: -0.5, paddingHorizontal: 16 },
  stats: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14 },
  stat: { marginRight: 28 },
  label: { color: palette.textMuted, fontSize: 13, fontWeight: '500' },
  valueRow: { flexDirection: 'row', alignItems: 'baseline' },
  value: { color: palette.text, fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.4, padding: 0 },
  unit: { color: palette.text, fontSize: 15, fontWeight: '600', marginLeft: 3 },
  achievements: { marginLeft: 'auto', alignItems: 'flex-end' },
  medals: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  prompt: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
  promptTitle: { color: palette.text, fontSize: 16, fontWeight: '700' },
  promptBody: { color: palette.textMuted, fontSize: 14, marginTop: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingTop: 4, paddingBottom: 8 },
  action: { minWidth: TOUCH + 20, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 },
  count: { color: palette.textMuted, fontSize: 14, fontWeight: '600' },
}));

const MEDAL_COLORS = ['gold', 'silver', 'gold'] as const;

export function ActivityCard({ activity, profile, achievements, prompt, onPress, onShare, onOpenComments, onToggleLike, likedOverride, commentCountOverride }: Props) {
  const styles = useStyles();
  const { palette } = useTheme();
  const reduce = useReducedMotion();
  const units = useUnits();
  const headline = describeActivity(activity, units.sys);
  const title = activityTitle(activity);
  const place = usePlaceName(activity);
  const banner = bannerFor(achievements, activity.sportType === 'ride' ? 'ride' : 'running');
  const firstAppearance = !seen.has(activity.id);
  React.useEffect(() => { seen.add(activity.id); }, [activity.id]);
  const [width, setWidth] = React.useState(0);

  const liked = likedOverride ?? activity.liked ?? false;
  const comments = commentCountOverride ?? activity.commentCount ?? 0;
  const pop = useSharedValue(1);
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));
  const like = () => {
    tap();
    if (!liked && !reduce) pop.set(withSequence(withSpring(1.35, { damping: 6, stiffness: 400 }), withSpring(1)));
    onToggleLike(!liked);
  };

  const distanceInUnit = Number(units.distance(activity.distanceMeters));
  const medals = Math.min(achievements.length, 3);

  return (
    <View style={styles.card} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${units.distance(activity.distanceMeters)} ${units.sys === 'imperial' ? 'miles' : 'kilometres'}`} onPress={onPress}>
        <View style={styles.header}>
          {profile?.photo ? <Image source={{ uri: profile.photo }} style={styles.avatar} /> : <View style={styles.avatarFallback}><Text style={styles.avatarText}>{profile?.name?.charAt(0).toUpperCase() ?? 'S'}</Text></View>}
          <View style={styles.who}>
            <Text style={styles.name}>{profile?.name ?? 'You'}</Text>
            <Text style={styles.when}>{relativeWhen(activity.startedAt)} · Stride</Text>
            <View style={styles.where}>
              <Icon name={headline.type.icon} size={16} color={palette.textMuted} />
              {place ? <Text style={styles.whereText} numberOfLines={1}>{place}</Text> : null}
            </View>
          </View>
        </View>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
        <View style={styles.stats}>
          <View style={styles.stat}>
            <Text style={styles.label}>Distance</Text>
            <View style={styles.valueRow}>
              {firstAppearance ? <CountUp value={distanceInUnit} decimals={2} style={styles.value} /> : <Text style={styles.value}>{units.distance(activity.distanceMeters)}</Text>}
              <Text style={styles.unit}>{units.distanceUnit}</Text>
            </View>
          </View>
          <View style={styles.stat}>
            <Text style={styles.label}>{headline.primary.label}</Text>
            <View style={styles.valueRow}><Text style={styles.value}>{headline.primary.value}</Text><Text style={styles.unit}>{headline.primary.unit}</Text></View>
          </View>
          {medals > 0 && (
            <View style={styles.achievements} accessibilityLabel={`${achievements.length} achievements`}>
              <Text style={styles.label}>Achievements</Text>
              <View style={styles.medals}>
                {Array.from({ length: medals }, (_, i) => <Icon key={i} name="medal" size={18} color={palette[MEDAL_COLORS[i]]} strokeWidth={2} />)}
                <Text style={styles.value}>{achievements.length}</Text>
              </View>
            </View>
          )}
        </View>
        {banner && <AchievementBanner text={banner.text} animate={firstAppearance} />}
        {width > 0 && <CardMap activity={activity} width={width - 2} />}
      </Pressable>
      {prompt && (
        <View style={styles.prompt}>
          <Text style={styles.promptTitle}>{prompt}</Text>
          <Text style={styles.promptBody}>{headline.time.label} {headline.time.value}{comments > 0 ? ` · ${comments} note${comments === 1 ? '' : 's'}` : ''}</Text>
        </View>
      )}
      <View style={styles.actions}>
        <PressableScale accessibilityRole="button" accessibilityLabel={liked ? 'Remove like' : 'Like'} accessibilityState={{ selected: liked }} onPress={like} style={styles.action} scale={0.9}>
          <Animated.View style={popStyle}><Icon name={liked ? 'heart-filled' : 'heart'} size={24} color={liked ? palette.accent : palette.text} /></Animated.View>
        </PressableScale>
        <PressableScale accessibilityRole="button" accessibilityLabel="Notes" onPress={onOpenComments} style={styles.action} scale={0.9}>
          <Icon name="comment" size={24} color={palette.text} />
          {comments > 0 && <Text style={styles.count}>{comments}</Text>}
        </PressableScale>
        <PressableScale accessibilityRole="button" accessibilityLabel="Share activity" onPress={onShare} style={styles.action} scale={0.9}>
          <Icon name="share" size={24} color={palette.text} />
        </PressableScale>
      </View>
    </View>
  );
}
