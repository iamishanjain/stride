import React from 'react';
import { Linking, Platform } from 'react-native';

export type PickedPhoto = { uri: string; width: number; height: number };
export type PhotoError = { kind: 'camera-denied'; canAskAgain: boolean } | { kind: 'failed'; message: string } | null;

/** Photos wider than this are resized before compositing so a 48 MP photo cannot exhaust memory. */
export const MAX_PHOTO_EDGE = 2048;

export function downscaleTarget(width: number, height: number, maxEdge = MAX_PHOTO_EDGE): { width: number; height: number } | null {
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return null;
  const scale = maxEdge / longest;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

async function prepare(asset: { uri: string; width: number; height: number }): Promise<PickedPhoto> {
  const target = downscaleTarget(asset.width, asset.height);
  if (!target) return { uri: asset.uri, width: asset.width, height: asset.height };
  const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator');
  const rendered = await ImageManipulator.manipulate(asset.uri).resize(target).renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
  return { uri: saved.uri, width: saved.width, height: saved.height };
}

/** Pick from the library or take a photo. Library picking uses the system picker (no permission needed); the camera asks. */
export function usePhoto() {
  const [photo, setPhoto] = React.useState<PickedPhoto | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<PhotoError>(null);

  const run = React.useCallback(async (source: 'library' | 'camera') => {
    setBusy(true);
    setError(null);
    try {
      const ImagePicker = await import('expo-image-picker');
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setError({ kind: 'camera-denied', canAskAgain: permission.canAskAgain });
          return;
        }
      }
      const result = source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (result.canceled || !result.assets[0]) return;
      setPhoto(await prepare(result.assets[0]));
    } catch (cause: unknown) {
      setError({ kind: 'failed', message: cause instanceof Error ? cause.message : 'Could not load that photo.' });
    } finally {
      setBusy(false);
    }
  }, []);

  return {
    photo,
    busy,
    error,
    cameraAvailable: Platform.OS !== 'web',
    pickFromLibrary: () => run('library'),
    takePhoto: () => run('camera'),
    clearError: () => setError(null),
    openSettings: () => void Linking.openSettings().catch(() => undefined),
  };
}
