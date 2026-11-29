import React from 'react';
import { Linking, Platform, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { EXPORT_WIDTH } from '../utils/layout';

export type ToastState = { message: string; tone: 'success' | 'error' } | null;
export type SaveProblem = { canAskAgain: boolean } | null;

type CanvasRef = React.RefObject<React.ComponentRef<typeof View> | null>;

/** Triggers a browser download (web fallback for share and save). */
function downloadOnWeb(uri: string, name: string): void {
  const link = document.createElement('a');
  link.href = uri;
  link.download = name;
  link.click();
}

/**
 * Renders the canvas to a full-resolution PNG (1080 px wide; transparent where the canvas is transparent)
 * and hands it to the system share sheet or the photo library.
 */
export function useShareExport(canvasRef: CanvasRef, size: { width: number; height: number }, fileName: string) {
  const [busy, setBusy] = React.useState<'share' | 'save' | null>(null);
  const [toast, setToast] = React.useState<ToastState>(null);
  const [saveProblem, setSaveProblem] = React.useState<SaveProblem>(null);

  React.useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  const render = React.useCallback(async (): Promise<string> => {
    const target = canvasRef.current;
    if (!target) throw new Error('The preview is not ready yet.');
    return captureRef(target, {
      format: 'png',
      quality: 1,
      result: Platform.OS === 'web' ? 'data-uri' : 'tmpfile',
      width: EXPORT_WIDTH,
      height: Math.round((EXPORT_WIDTH * size.height) / size.width),
    });
  }, [canvasRef, size.height, size.width]);

  const share = React.useCallback(async () => {
    setBusy('share');
    try {
      const uri = await render();
      if (Platform.OS === 'web') {
        downloadOnWeb(uri, `${fileName}.png`);
        setToast({ message: 'Image downloaded', tone: 'success' });
        return;
      }
      const Sharing = await import('expo-sharing');
      if (!(await Sharing.isAvailableAsync())) {
        setToast({ message: 'Sharing is not available on this device', tone: 'error' });
        return;
      }
      await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Share your activity' });
    } catch (error: unknown) {
      setToast({ message: error instanceof Error ? error.message : 'Could not create the image', tone: 'error' });
    } finally {
      setBusy(null);
    }
  }, [fileName, render]);

  const save = React.useCallback(async () => {
    setBusy('save');
    setSaveProblem(null);
    try {
      const uri = await render();
      if (Platform.OS === 'web') {
        downloadOnWeb(uri, `${fileName}.png`);
        setToast({ message: 'Image downloaded', tone: 'success' });
        return;
      }
      const MediaLibrary = await import('expo-media-library');
      // Write-only access is enough to add a photo; we never read the library.
      const permission = await MediaLibrary.requestPermissionsAsync(true, ['photo']);
      if (!permission.granted) {
        setSaveProblem({ canAskAgain: permission.canAskAgain });
        return;
      }
      await MediaLibrary.Asset.create(uri);
      setToast({ message: 'Saved to your photos', tone: 'success' });
    } catch (error: unknown) {
      setToast({ message: error instanceof Error ? error.message : 'Could not save the image', tone: 'error' });
    } finally {
      setBusy(null);
    }
  }, [fileName, render]);

  return {
    busy,
    toast,
    saveProblem,
    share,
    save,
    dismissSaveProblem: () => setSaveProblem(null),
    openSettings: () => void Linking.openSettings().catch(() => undefined),
  };
}
