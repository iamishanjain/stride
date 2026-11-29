/** Clean, low-contrast light map: soft greys, muted parks, no points of interest. */
export const LIGHT_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#f1f1f2' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#6c6c72' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#e4e4e6' }] },
  { featureType: 'landscape.natural', elementType: 'geometry', stylers: [{ color: '#e3ebe0' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#d9e6d4' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#d4e0ea' }] },
  { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
];
