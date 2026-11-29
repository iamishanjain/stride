import { Buffer } from 'buffer';
import { encode } from 'jpeg-js';
import { ACTIVITY_TYPES } from '../tracking/config/activityTypes';
import { Detection, decodeSsd, judgeHelmet } from './helmetVerdict';
import { decideGate, requiresHelmetCheck } from './helmetGate';
import { decodeJpegBase64, resizeRgb, toInputBuffer } from './imageTensor';

const big: Detection['box'] = [0.1, 0.2, 0.6, 0.8]; // a head-sized box
const det = (classId: number, score: number, box: Detection['box'] = big): Detection => ({ classId, score, box });

describe('judgeHelmet', () => {
  it('passes only a confident helmet', () => {
    expect(judgeHelmet([det(0, 0.9)]).status).toBe('helmet');
    expect(judgeHelmet([det(0, 0.6)]).status).toBe('helmet');
    expect(judgeHelmet([det(0, 0.59)]).status).toBe('unclear'); // not confident enough: retake, never pass
  });

  it('blocks a confident bare head, even if a helmet is also seen (a helmet in hand, not on)', () => {
    expect(judgeHelmet([det(1, 0.8)]).status).toBe('no-helmet');
    expect(judgeHelmet([det(0, 0.7), det(1, 0.85)]).status).toBe('no-helmet');
    expect(judgeHelmet([det(0, 0.7), det(1, 0.7)]).status).toBe('no-helmet'); // helmet must beat, not tie, a bare head
  });

  it('is unclear when nothing confident is found, and ignores tiny boxes', () => {
    expect(judgeHelmet([]).status).toBe('unclear');
    expect(judgeHelmet([det(1, 0.3)]).status).toBe('unclear');
    expect(judgeHelmet([det(0, 0.95, [0.1, 0.1, 0.15, 0.15])]).status).toBe('unclear'); // 0.25% of the picture
    expect(judgeHelmet([det(7, 0.99)]).status).toBe('unclear'); // some other class
  });

  it('reports the scores it used', () => {
    expect(judgeHelmet([det(0, 0.9), det(1, 0.2)])).toEqual({ status: 'helmet', helmetScore: 0.9, noHelmetScore: 0.2 });
  });
});

describe('decodeSsd', () => {
  it('reads boxes, classes and scores, honouring the count', () => {
    const result = decodeSsd({ boxes: [0.1, 0.2, 0.6, 0.8, 0, 0, 0, 0], classes: [1, 0], scores: [0.8, 0.9], count: 1 });
    expect(result).toEqual([{ classId: 1, score: 0.8, box: [0.1, 0.2, 0.6, 0.8] }]);
  });
  it('drops padding rows and invalid numbers', () => {
    expect(decodeSsd({ boxes: [NaN, 0, 1, 1, 0, 0, 1, 1], classes: [0, 0], scores: [0.9, 0], count: 2 })).toEqual([]);
    expect(decodeSsd({ boxes: [], classes: [], scores: [], count: 5 })).toEqual([]);
    expect(decodeSsd({ boxes: [0, 0, 1, 1], classes: [1.0000001], scores: [0.5], count: 1 })[0].classId).toBe(1);
  });
});

describe('decideGate', () => {
  it('lets the ride start only on a helmet', () => {
    expect(decideGate({ verdict: { status: 'helmet', helmetScore: 0.9, noHelmetScore: 0 } }).kind).toBe('allow');
    const none = decideGate({ verdict: { status: 'no-helmet', helmetScore: 0, noHelmetScore: 0.9 } });
    expect(none).toMatchObject({ kind: 'block', reason: 'no-helmet', canRetry: true });
    expect(none.kind === 'block' && none.message).toMatch(/helmet/i);
    expect(decideGate({ verdict: { status: 'unclear', helmetScore: 0, noHelmetScore: 0 } })).toMatchObject({ kind: 'block', reason: 'unclear' });
  });
  it('blocks on every failure, so a broken check can never wave anyone through', () => {
    for (const failure of ['camera-denied', 'model-unavailable', 'failed'] as const) expect(decideGate({ failure }).kind).toBe('block');
    expect(decideGate({ failure: 'model-unavailable' })).toMatchObject({ canRetry: false });
  });
});

describe('requiresHelmetCheck', () => {
  it('is data-driven: rides require it, runs do not, and a build can switch it off', () => {
    expect(requiresHelmetCheck(ACTIVITY_TYPES.ride, true)).toBe(true);
    expect(requiresHelmetCheck(ACTIVITY_TYPES.running, true)).toBe(false);
    expect(requiresHelmetCheck(ACTIVITY_TYPES.ride, false)).toBe(false);
  });
});

describe('image tensor', () => {
  const makeJpeg = (w: number, h: number) => {
    const data = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i += 1) { data[i * 4] = 200; data[i * 4 + 1] = 100; data[i * 4 + 2] = 50; data[i * 4 + 3] = 255; }
    return encode({ data, width: w, height: h }, 95).data.toString('base64');
  };
  it('decodes a base64 JPEG to packed RGB', () => {
    const image = decodeJpegBase64(makeJpeg(16, 8));
    expect(image).toMatchObject({ width: 16, height: 8 });
    expect(image.data).toHaveLength(16 * 8 * 3);
    expect(Math.abs(image.data[0] - 200)).toBeLessThan(8); // JPEG is lossy
    expect(decodeJpegBase64(`data:image/jpeg;base64,${makeJpeg(4, 4)}`).width).toBe(4);
  });
  it('resizes to the model input, leaves matching sizes untouched', () => {
    const image = decodeJpegBase64(makeJpeg(16, 8));
    const out = resizeRgb(image, 32, 32);
    expect(out).toMatchObject({ width: 32, height: 32 });
    expect(out.data).toHaveLength(32 * 32 * 3);
    expect(resizeRgb(image, 16, 8)).toBe(image);
  });
  it('builds uint8 and float32 inputs', () => {
    const image = { width: 1, height: 2, data: new Uint8Array([0, 128, 255, 255, 128, 0]) };
    expect(new Uint8Array(toInputBuffer(image, 'uint8'))).toEqual(image.data);
    const floats = new Float32Array(toInputBuffer(image, 'float32'));
    expect(floats[0]).toBe(0);
    expect(floats[2]).toBe(1);
    expect(floats[1]).toBeCloseTo(128 / 255, 6);
  });
});
