/**
 * Bundled model hook. By default no model is bundled. To ship one inside the app:
 *   1. put the file at `assets/models/helmet.tflite`
 *   2. replace the body with:  `return require('../../../assets/models/helmet.tflite');`
 * (`metro.config.js` already treats `.tflite` as an asset.) Left empty so the app builds without a model file.
 */
export function loadBundledHelmetModel(): number | null {
  return null;
}
