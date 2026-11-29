/** Everything tinted toward Stride orange (low saturation), labels off, so an orange route still reads. */
export const ACCENT_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#f6ddd0' }] },
  { elementType: 'labels', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#fff6f0' }] },
  { featureType: 'landscape.natural', elementType: 'geometry', stylers: [{ color: '#efcfbf' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#e6bfae' }] },
];
