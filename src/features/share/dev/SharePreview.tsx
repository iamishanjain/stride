import React from 'react';
import { Activity } from '../../tracking/types/tracking.types';
import { loop, rideWithRedLight, T0 } from '../../tracking/__fixtures__/tracks';
import { ShareStudioScreen } from '../screens/ShareStudioScreen';

/**
 * Development-only harness (web, `?sharePreview=run|ride|empty`) so the Share Studio can be screenshotted
 * with realistic data without recording an activity. Never reachable in production builds.
 */
export function SharePreview({ kind }: { kind: string }) {
  const activity = React.useMemo<Activity>(() => {
    if (kind === 'ride') {
      const ride = rideWithRedLight({ cruiseSeconds: 240, stopSeconds: 40 });
      return { id: 'preview-ride', sportType: 'ride', title: 'Evening Ride', startedAt: T0, distanceMeters: ride.distanceMeters, elapsedSeconds: 520, movingSeconds: 480, maxSpeedMps: 13, stopCount: 1, status: 'finished', points: ride.points.map((p, i) => ({ ...p, latitude: p.latitude + Math.sin(i / 40) * 0.0012, segmentNumber: 1 })) };
    }
    if (kind === 'empty') return { id: 'preview-empty', sportType: 'running', startedAt: T0, distanceMeters: 0, elapsedSeconds: 600, status: 'finished', points: [] };
    const points = loop(400, 3.2).map((p, i) => ({ ...p, longitude: p.longitude + Math.sin(i / 25) * 0.0004, segmentNumber: 1 }));
    return { id: 'preview-run', sportType: 'running', title: 'Morning Run', startedAt: T0, distanceMeters: 8120, elapsedSeconds: 2540, status: 'finished', points };
  }, [kind]);
  return <ShareStudioScreen activity={activity} onClose={() => undefined} />;
}
