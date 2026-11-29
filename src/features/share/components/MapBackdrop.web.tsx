import React from 'react';
import { Coordinate } from '../../tracking/types/tracking.types';
import { fitProjector, Projector } from '../utils/projection';

export type BackdropResult = { imageUri: string | null; project: Projector; fallbackReason?: string };

type Props = { coordinates: Coordinate[]; width: number; height: number; dark: boolean; onReady: (result: BackdropResult) => void };

/** Web has no native map snapshot: hand back the schematic projector straight away. */
export function MapBackdrop({ coordinates, width, height, onReady }: Props) {
  React.useEffect(() => {
    onReady({ imageUri: null, project: fitProjector(coordinates, width, height, { padding: 48 }) });
  }, [coordinates, width, height, onReady]);
  return null;
}
