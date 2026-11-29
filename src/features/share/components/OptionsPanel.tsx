import React from 'react';
import { View } from 'react-native';
import { Activity } from '../../tracking/types/tracking.types';
import { getActivityType } from '../../tracking/config/activityTypes';
import { createStyles, TOUCH } from '../../../ui/theme';
import { Text } from '../../../ui/Text';
import { Chip, PressableScale } from '../../../ui/UiComponents';
import { OverlayOptions, statSetsFor } from '../utils/layout';
import { TemplateId, getTemplate } from '../utils/templates';

type Props = {
  activity: Activity;
  template: TemplateId;
  options: OverlayOptions;
  onChange: (patch: Partial<OverlayOptions>) => void;
  hasMap: boolean;
  framed: boolean;
  onAdjustMap: () => void;
  onFitRoute: () => void;
  hasRoute: boolean;
  onResetLayout: () => void;
  hasPhoto: boolean;
};

const SWATCH: Record<string, string> = { white: '#FFFFFF', black: '#111113', accent: '#F2530D' };

const useStyles = createStyles((palette) => ({
  wrap: { paddingHorizontal: 16, gap: 14, paddingTop: 4 },
  heading: { color: palette.textMuted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  swatches: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  swatch: { width: TOUCH - 8, height: TOUCH - 8, borderRadius: (TOUCH - 8) / 2, borderWidth: 2, borderColor: palette.line, alignItems: 'center', justifyContent: 'center' },
  swatchSelected: { borderColor: palette.accent },
  speedSwatch: { backgroundColor: '#2A6FDB' },
  reset: { alignSelf: 'flex-start', minHeight: TOUCH, justifyContent: 'center' },
  resetText: { color: palette.accent, fontSize: 14, fontWeight: '700' },
}));

/** Element toggles, stat set, colours and weights. Which rows appear depends on the template. */
export function OptionsPanel({ activity, template, options, onChange, hasMap, framed, onAdjustMap, onFitRoute, hasRoute, onResetLayout, hasPhoto }: Props) {
  const styles = useStyles();
  const speedType = getActivityType(activity.sportType).speedColoredRoute;
  const tpl = getTemplate(template);
  const routeTemplate = tpl.mapRect != null || tpl.routeRect != null;
  const routeColors: OverlayOptions['routeColor'][] = speedType ? ['speed', 'accent', 'white', 'black'] : ['accent', 'white', 'black'];
  return (
    <View style={styles.wrap}>
      <View>
        <Text style={styles.heading}>Show</Text>
        <View style={styles.chips}>
          {hasRoute && routeTemplate && <Chip label="Route" active={options.showRoute} onPress={() => onChange({ showRoute: !options.showRoute })} />}
          <Chip label="Stats" active={options.showStats} onPress={() => onChange({ showStats: !options.showStats })} />
          <Chip label="Title" active={options.showTitle} onPress={() => onChange({ showTitle: !options.showTitle })} />
          <Chip label="Date" active={options.showDate} onPress={() => onChange({ showDate: !options.showDate })} />
          <Chip label="Elevation" active={options.showElevation} onPress={() => onChange({ showElevation: !options.showElevation })} />
          <Chip label="Stride mark" active={options.showWatermark} onPress={() => onChange({ showWatermark: !options.showWatermark })} />
        </View>
      </View>
      <View>
        <Text style={styles.heading}>Stats</Text>
        <View style={styles.chips}>
          {statSetsFor(activity).map((set) => <Chip key={set.id} label={set.label} active={options.statSet === set.id} onPress={() => onChange({ statSet: set.id })} />)}
        </View>
      </View>
      <View>
        <Text style={styles.heading}>Text colour</Text>
        <View style={styles.swatches}>
          {(['white', 'black', 'accent'] as const).map((color) => (
            <PressableScale key={color} accessibilityRole="radio" accessibilityLabel={`Text ${color}`} accessibilityState={{ selected: options.textColor === color }} onPress={() => onChange({ textColor: color })} style={[styles.swatch, options.textColor === color && styles.swatchSelected, { backgroundColor: SWATCH[color] }]}><View /></PressableScale>
          ))}
        </View>
      </View>
      {hasRoute && routeTemplate && (
        <View>
          <Text style={styles.heading}>Route</Text>
          <View style={styles.swatches}>
            {routeColors.map((color) => (
              <PressableScale key={color} accessibilityRole="radio" accessibilityLabel={color === 'speed' ? 'Route coloured by speed' : `Route ${color}`} accessibilityState={{ selected: options.routeColor === color }} onPress={() => onChange({ routeColor: color })} style={[styles.swatch, options.routeColor === color && styles.swatchSelected, color === 'speed' ? styles.speedSwatch : { backgroundColor: SWATCH[color] }]}><View /></PressableScale>
            ))}
            <View style={styles.chips}>
              {([3, 5, 8] as const).map((width) => <Chip key={width} label={width === 3 ? 'Thin' : width === 5 ? 'Medium' : 'Bold'} active={options.routeWidth === width} onPress={() => onChange({ routeWidth: width })} />)}
            </View>
          </View>
        </View>
      )}
      {hasRoute && routeTemplate && (
        <>
          <View>
            <Text style={styles.heading}>Line</Text>
            <View style={styles.chips}>
              <Chip label="Solid" active={options.routeStyle === 'solid'} onPress={() => onChange({ routeStyle: 'solid' })} />
              <Chip label="Neon glow" active={options.routeStyle === 'neon'} onPress={() => onChange({ routeStyle: 'neon' })} />
            </View>
          </View>
          <View>
            <Text style={styles.heading}>Start and finish</Text>
            <View style={styles.chips}>
              {(['dots', 'flags', 'none'] as const).map((m) => <Chip key={m} label={m === 'dots' ? 'Dots' : m === 'flags' ? 'Flags' : 'None'} active={options.markers === m} onPress={() => onChange({ markers: m })} />)}
              <Chip label="Km labels" active={options.kmLabels} onPress={() => onChange({ kmLabels: !options.kmLabels })} />
            </View>
          </View>
        </>
      )}
      {hasMap && (
        <View>
          <Text style={styles.heading}>Map frame</Text>
          <View style={styles.chips}>
            <Chip label="Adjust map" onPress={onAdjustMap} />
            {framed && <Chip label="Fit route" onPress={onFitRoute} />}
          </View>
        </View>
      )}
      {template === 'photo' && hasPhoto && (
        <View>
          <Text style={styles.heading}>Photo shade</Text>
          <View style={styles.chips}>
            {([0, 0.25, 0.5] as const).map((scrim) => <Chip key={scrim} label={scrim === 0 ? 'None' : scrim === 0.25 ? 'Light' : 'Strong'} active={options.scrim === scrim} onPress={() => onChange({ scrim })} />)}
          </View>
        </View>
      )}
      <PressableScale accessibilityRole="button" onPress={onResetLayout} style={styles.reset}>
        <Text style={styles.resetText}>Reset layout</Text>
      </PressableScale>
    </View>
  );
}
