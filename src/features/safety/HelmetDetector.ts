import { Platform } from 'react-native';
import { HELMET_MODEL } from './helmetConfig';
import { Detection, HelmetVerdict, decodeSsd, judgeHelmet } from './helmetVerdict';
import { decodeJpegBase64, resizeRgb, toInputBuffer } from './imageTensor';
import { loadBundledHelmetModel } from './helmetModelAsset';

export type DetectorStatus = { ok: true } | { ok: false; reason: string };

/** Anything that can look at a selfie and say whether a helmet is on. The TFLite one below is the default. */
export interface HelmetDetector {
  status(): Promise<DetectorStatus>;
  /** `photoUri` is a local file. The detector never uploads it and callers delete it afterwards. */
  analyze(photoUri: string): Promise<HelmetVerdict>;
}

/** Best-effort delete of a temporary photo. A failure to delete never breaks the check. */
export async function deleteFile(uri: string): Promise<void> {
  try {
    const { File } = await import('expo-file-system');
    new File(uri).delete();
  } catch {
    // Already gone or not deletable: nothing to do.
  }
}

type TfliteModel = { run(inputs: ArrayBuffer[]): Promise<ArrayBuffer[]>; inputs?: { dataType?: string }[] };
let modelPromise: Promise<TfliteModel | null> | null = null;

async function loadModel(): Promise<TfliteModel | null> {
  if (Platform.OS === 'web') return null;
  const source = HELMET_MODEL.source ? { url: HELMET_MODEL.source } : loadBundledHelmetModel();
  if (!source) return null;
  // A lazy require (not an import): the native TensorFlow Lite module must not be evaluated at app start, or on web.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { loadTensorflowModel } = require('react-native-fast-tflite') as typeof import('react-native-fast-tflite');
  return (await loadTensorflowModel(source as never, [])) as unknown as TfliteModel;
}

const readModel = () => (modelPromise ??= loadModel().catch(() => null));

/** The on-device detector: resize the selfie to the model's input, run TensorFlow Lite, judge the detections. */
export const tfliteHelmetDetector: HelmetDetector = {
  async status() {
    if (Platform.OS === 'web') return { ok: false, reason: 'The helmet check needs the phone app.' };
    return (await readModel()) ? { ok: true } : { ok: false, reason: 'No helmet model is installed in this build.' };
  },
  async analyze(photoUri) {
    const model = await readModel();
    if (!model) throw new Error('Helmet model unavailable');
    const { width, height } = HELMET_MODEL.input;
    const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator');
    const resized = await (await ImageManipulator.manipulate(photoUri).resize({ width, height }).renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.9, base64: true });
    if (!resized.base64) throw new Error('Could not read the photo');
    // The resized copy is only needed for this check: remove it as soon as it is decoded.
    void deleteFile(resized.uri);
    const image = resizeRgb(decodeJpegBase64(resized.base64), width, height);
    const dataType = model.inputs?.[0]?.dataType === 'float32' ? 'float32' : 'uint8';
    const outputs = await model.run([toInputBuffer(image, dataType)]);
    const out = HELMET_MODEL.outputs;
    const detections: Detection[] = decodeSsd({
      boxes: new Float32Array(outputs[out.boxes]),
      classes: new Float32Array(outputs[out.classes]),
      scores: new Float32Array(outputs[out.scores]),
      count: new Float32Array(outputs[out.count])[0] ?? 0,
    });
    return judgeHelmet(detections);
  },
};

let detector: HelmetDetector = tfliteHelmetDetector;
export const getHelmetDetector = () => detector;
/** Swap the detector (tests, or a different engine). */
export function setHelmetDetector(next: HelmetDetector): void {
  detector = next;
}
