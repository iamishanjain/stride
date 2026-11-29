/**
 * The helmet model contract. Stride does not ship a model: you supply a TensorFlow Lite object-detection model and
 * describe it here (or through the environment). The defaults match the common "SSD with post-processing" export.
 *
 * Model requirements
 *  - one input: RGB image, `input.width` × `input.height`, uint8 (0 to 255) or float32 (0 to 1)
 *  - four outputs (post-processed SSD): boxes [1, N, 4] as ymin/xmin/ymax/xmax (0 to 1), classes [1, N],
 *    scores [1, N], count [1]
 *  - class ids for "helmet worn" and for "head without helmet" listed in `labels`
 *
 * Where the model comes from (first match wins)
 *  1. `EXPO_PUBLIC_HELMET_MODEL_URL`: an https:// or file:// URL, loaded and cached by the native library
 *  2. a bundled asset: add the file, then require it in `helmetModelAsset.ts` (see docs/helmet-check.md)
 */
export const HELMET_MODEL = {
  input: { width: 320, height: 320 },
  outputs: { boxes: 0, classes: 1, scores: 2, count: 3 },
  labels: { helmet: [0], noHelmet: [1] },
  /** A detection must reach this confidence to count. The helmet bar is higher: a wrong "yes" is the dangerous mistake. */
  thresholds: { helmet: 0.6, noHelmet: 0.5 },
  /** Ignore boxes smaller than this fraction of the picture: they are far-away or background false alarms. */
  minBoxArea: 0.04,
  source: process.env.EXPO_PUBLIC_HELMET_MODEL_URL ?? null,
} as const;

/** The check can be turned off for a build with `EXPO_PUBLIC_HELMET_CHECK=off` (for example while no model exists yet). */
export const HELMET_CHECK_ENFORCED = process.env.EXPO_PUBLIC_HELMET_CHECK !== 'off';

export type HelmetModelConfig = typeof HELMET_MODEL;
