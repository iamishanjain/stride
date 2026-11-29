import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export type IconName =
  | 'home' | 'map' | 'list' | 'user' | 'run' | 'ride' | 'chevron-right' | 'chevron-left' | 'share'
  | 'pause' | 'play' | 'stop' | 'flame' | 'gps' | 'pencil' | 'plus' | 'check' | 'arrow-up-right' | 'signal' | 'close' | 'image' | 'camera' | 'download';

/** One consistent 24×24 stroke icon set (1.8 stroke, round caps). No emoji anywhere in the UI. */
const paths: Record<IconName, React.ReactNode> = {
  home: <><Path d="m3 10.5 9-7.5 9 7.5" /><Path d="M5.5 9.5V21h13V9.5M10 21v-6h4v6" /></>,
  map: <><Path d="M12 21s7-4.6 7-11a7 7 0 1 0-14 0c0 6.4 7 11 7 11Z" /><Circle cx="12" cy="10" r="2.4" /></>,
  list: <><Path d="M8 6h12M8 12h12M8 18h12" /><Circle cx="4" cy="6" r="1" /><Circle cx="4" cy="12" r="1" /><Circle cx="4" cy="18" r="1" /></>,
  user: <><Circle cx="12" cy="8" r="4" /><Path d="M4.5 21a7.5 7.5 0 0 1 15 0" /></>,
  run: <><Circle cx="14.5" cy="4.5" r="2" /><Path d="m9 21 3-6-3-3 2-5 4 2 3 3M12 15l4 1v5M8 9l-3 3" /></>,
  ride: <><Circle cx="5.5" cy="16.5" r="3.5" /><Circle cx="18.5" cy="16.5" r="3.5" /><Path d="M5.5 16.5 9 9h5l2 4M9 9 8 6H6M14 9l4.5 7.5M12 13h4" /></>,
  'chevron-right': <Path d="m9 5 7 7-7 7" />,
  'chevron-left': <Path d="m15 5-7 7 7 7" />,
  share: <><Path d="M12 15V3M7.5 7.5 12 3l4.5 4.5" /><Path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" /></>,
  pause: <Path d="M8 5v14M16 5v14" strokeWidth={3} />,
  play: <Path d="M7 4.5v15l12-7.5-12-7.5Z" fill="currentColor" />,
  stop: <Path d="M6.5 6.5h11v11h-11z" fill="currentColor" />,
  flame: <Path d="M12 22c4 0 7-2.7 7-6.6 0-3-1.9-5-3.5-6.7-.4 1.4-1.2 2.3-2.2 2.7.3-3.2-.8-6-3.6-8.4C9.4 7.6 5 10 5 15.4 5 19.3 8 22 12 22Z" />,
  gps: <><Circle cx="12" cy="12" r="3" /><Circle cx="12" cy="12" r="7.5" /><Path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3" /></>,
  pencil: <><Path d="m4 20 1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1Z" /><Path d="m14.5 6.5 3 3" /></>,
  plus: <Path d="M12 5v14M5 12h14" />,
  check: <Path d="m5 12.5 4.5 4.5L19 7.5" />,
  'arrow-up-right': <Path d="M7 17 17 7M8 7h9v9" />,
  close: <Path d="M6 6l12 12M18 6 6 18" />,
  image: <><Path d="M4 5h16v14H4z" /><Circle cx="9" cy="10" r="1.6" /><Path d="m4 17 5-5 4 4 3-3 4 4" /></>,
  camera: <><Path d="M4 8h3l1.5-2h7L17 8h3v11H4z" /><Circle cx="12" cy="13" r="3.4" /></>,
  download: <><Path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" /><Path d="M5 19h14" /></>,
  signal: <Path d="M4 20v-3M9 20v-7M14 20V9M19 20V4" />,
};

type Props = { name: IconName; size?: number; color: string; strokeWidth?: number };

export function Icon({ name, size = 22, color, strokeWidth = 1.8 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" color={color}>
      {paths[name]}
    </Svg>
  );
}
