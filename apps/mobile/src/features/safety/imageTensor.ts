import { Buffer } from 'buffer';
import { decode } from 'jpeg-js';

export type RgbImage = { width: number; height: number; data: Uint8Array };

/** Decodes a base64 JPEG into packed RGB bytes (jpeg-js needs a Buffer, which React Native does not provide globally). */
export function decodeJpegBase64(base64: string): RgbImage {
  const raw = base64.replace(/^data:image\/\w+;base64,/, '');
  const decoded = decode(Buffer.from(raw, 'base64'), { useTArray: true, formatAsRGBA: false });
  return { width: decoded.width, height: decoded.height, data: decoded.data };
}

/** Nearest-neighbour resize of packed RGB. Used only when the picture is not already the model's input size. */
export function resizeRgb(image: RgbImage, width: number, height: number): RgbImage {
  if (image.width === width && image.height === height) return image;
  const out = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    const sy = Math.min(image.height - 1, Math.floor((y * image.height) / height));
    for (let x = 0; x < width; x += 1) {
      const sx = Math.min(image.width - 1, Math.floor((x * image.width) / width));
      const from = (sy * image.width + sx) * 3;
      const to = (y * width + x) * 3;
      out[to] = image.data[from];
      out[to + 1] = image.data[from + 1];
      out[to + 2] = image.data[from + 2];
    }
  }
  return { width, height, data: out };
}

/** The ArrayBuffer a model input expects: raw uint8 bytes, or float32 scaled to 0 to 1. */
export function toInputBuffer(image: RgbImage, dataType: 'uint8' | 'float32'): ArrayBuffer {
  if (dataType === 'uint8') return image.data.buffer.slice(image.data.byteOffset, image.data.byteOffset + image.data.byteLength) as ArrayBuffer;
  const floats = new Float32Array(image.data.length);
  for (let i = 0; i < image.data.length; i += 1) floats[i] = image.data[i] / 255;
  return floats.buffer as ArrayBuffer;
}
