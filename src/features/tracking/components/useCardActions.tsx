import React from 'react';
import { Activity } from '../types/tracking.types';
import { Achievement } from '../../achievements/timeline';
import { promptsForFeed } from '../../achievements/prompts';
import { buildFeedContexts } from '../../achievements/feedContext';
import { setActivityLiked } from '../../../database/repositories/ActivityRepository';
import { activityTitle } from '../services/ActivityFormat';
import { CardActions } from './ActivityCard';
import { CommentsSheet } from './CommentsSheet';

/**
 * Shared by Home and Feed: optimistic likes, the notes sheet, and the per-card friendly line.
 * Returns the props to spread on each card and the sheet element to render once.
 */
export function useCardActions(
  activities: Activity[],
  achievements: Record<string, Achievement[]>,
  handlers: { onSelect: (activity: Activity) => void; onShare: (activity: Activity) => void },
  allDates?: string[],
) {
  const [liked, setLiked] = React.useState<Record<string, boolean>>({});
  const [counts, setCounts] = React.useState<Record<string, number>>({});
  const [commenting, setCommenting] = React.useState<Activity | null>(null);

  const prompts = React.useMemo(() => {
    const contexts = buildFeedContexts(activities, achievements, allDates);
    // Contexts are per activity (oldest-first streak maths); lines are assigned in the order cards are shown.
    const lines = promptsForFeed(activities.map((a) => contexts.find((c) => c.id === a.id)!));
    return Object.fromEntries(activities.map((a, i) => [a.id, lines[i]]));
  }, [activities, achievements, allDates]);

  const forActivity = (activity: Activity): CardActions & { prompt: string | null; achievements: Achievement[] } => ({
    onPress: () => handlers.onSelect(activity),
    onShare: () => handlers.onShare(activity),
    onOpenComments: () => setCommenting(activity),
    onToggleLike: (next) => {
      setLiked((state) => ({ ...state, [activity.id]: next }));
      void setActivityLiked(activity.id, next).catch(() => setLiked((state) => ({ ...state, [activity.id]: !next })));
    },
    likedOverride: liked[activity.id],
    commentCountOverride: counts[activity.id],
    prompt: prompts[activity.id] ?? null,
    achievements: achievements[activity.id] ?? [],
  });

  const sheet = (
    <CommentsSheet
      activityId={commenting?.id ?? null}
      title={commenting ? activityTitle(commenting) : ''}
      onClose={() => setCommenting(null)}
      onCountChange={(count) => commenting && setCounts((state) => ({ ...state, [commenting.id]: count }))}
    />
  );
  return { forActivity, sheet };
}
