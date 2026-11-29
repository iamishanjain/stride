import React from 'react';
import { ActivityFeedScreen } from '../../activities/screens/ActivityFeedScreen';
import { Activity } from '../../tracking/types/tracking.types';
import { loop, rideWithRedLight } from '../../tracking/__fixtures__/tracks';
import { Achievement } from '../timeline';
import { setActivityFeedService } from '../../activities/services/ActivityFeedService';
import { HelmetResultCard } from '../../safety/HelmetResultCard';
import { decideGate } from '../../safety/helmetGate';
import { PostActivitySummary } from '../../tracking/components/PostActivitySummary';

/** Development-only (web, `?cardsPreview=1`): the feed with realistic cards, no database needed. */
export function CardsPreview() {
  const [now] = React.useState(() => Date.now());
  const activities = React.useMemo<Activity[]>(() => {
    const run = loop(300, 3.1, { intervalSeconds: 4 }).map((p, i) => ({ ...p, longitude: p.longitude + Math.sin(i / 8) * 0.0004, segmentNumber: 1 }));
    const ride = rideWithRedLight({ cruiseSeconds: 200, stopSeconds: 30 });
    return [
      { id: 'a', sportType: 'running', title: 'Morning Run', placeName: 'Jaipur, Rajasthan', liked: true, commentCount: 2, startedAt: now - 20 * 3600_000, distanceMeters: 2860, elapsedSeconds: 1038, status: 'finished', points: run },
      { id: 'b', sportType: 'ride', title: 'Evening Ride', placeName: 'Jaipur, Rajasthan', startedAt: now - 70 * 3600_000, distanceMeters: ride.distanceMeters, elapsedSeconds: 460, movingSeconds: 430, maxSpeedMps: 13, status: 'finished', points: ride.points.map((p, i) => ({ ...p, latitude: p.latitude + Math.sin(i / 30) * 0.0008, segmentNumber: 1 })) },
      { id: 'c', sportType: 'running', title: 'Evening Jog', placeName: '', startedAt: now - 120 * 3600_000, distanceMeters: 5120, elapsedSeconds: 1700, status: 'finished', points: run },
    ];
  }, [now]);
  // The preview answers feed queries from memory, through the same interface the database implements.
  React.useMemo(() => setActivityFeedService({
    query: async (q) => {
      const text = q.query.trim().toLowerCase();
      const items = activities.filter((a) => (q.type === 'all' || (a.sportType ?? 'running') === q.type) && (!text || `${a.title ?? ''} ${a.placeName ?? ''}`.toLowerCase().includes(text)));
      return { items: items.slice(q.offset, q.offset + q.limit), total: items.length };
    },
    months: async () => ['2026-06'],
  }), [activities]);
  const achievements: Record<string, Achievement[]> = {
    a: [{ kind: 'fastest_1k', value: 330, previous: 345 }, { kind: 'longest', value: 2860, previous: 2000 }, { kind: 'streak_3', value: 3, previous: null }],
    b: [{ kind: 'top_speed', value: 13, previous: 11 }],
  };
  return (
    <ActivityFeedScreen
      hiddenIds={[]}
      profile={{ id: 'p', name: 'Ishan Jain', email: '', photo: null }}
      totals={{ count: 2, distanceMeters: 8000, elapsedSeconds: 2700, longestDistanceMeters: 5120 }}
      rideTotals={{ count: 1, distanceMeters: 4800, elapsedSeconds: 430, longestDistanceMeters: 4800 }}
      achievements={achievements}
      onSelect={() => undefined}
      onShare={() => undefined}
      onDelete={() => undefined}
    />
  );
}

/** Development-only (web, `?summaryPreview=1`): the post-activity screen with a sample run (the web build cannot save to the database). */
export function SummaryPreview() {
  const activity = React.useMemo<Activity>(() => {
    const points = loop(300, 3.1, { intervalSeconds: 4 }).map((p, i) => ({ ...p, longitude: p.longitude + Math.sin(i / 8) * 0.0004, segmentNumber: 1 }));
    return { id: 'summary-preview', sportType: 'running', startedAt: Date.UTC(2026, 5, 1), distanceMeters: 5120, elapsedSeconds: 1670, status: 'finished', points };
  }, []);
  return <PostActivitySummary activity={activity} onShare={() => undefined} onDone={() => undefined} />;
}

/** Development-only (web, `?helmetPreview=helmet|no-helmet|unclear|denied|unavailable`): the helmet gate's answers without a camera. */
export function HelmetPreview({ kind }: { kind: string }) {
  const outcome = kind === 'helmet' ? decideGate({ verdict: { status: 'helmet', helmetScore: 0.9, noHelmetScore: 0 } })
    : kind === 'unclear' ? decideGate({ verdict: { status: 'unclear', helmetScore: 0.2, noHelmetScore: 0.1 } })
    : kind === 'denied' ? decideGate({ failure: 'camera-denied' })
    : kind === 'unavailable' ? decideGate({ failure: 'model-unavailable' })
    : decideGate({ verdict: { status: 'no-helmet', helmetScore: 0.1, noHelmetScore: 0.9 } });
  return <HelmetResultCard outcome={outcome} onRetry={() => undefined} onCancel={() => undefined} />;
}
