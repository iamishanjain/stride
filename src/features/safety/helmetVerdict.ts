import { HELMET_MODEL, HelmetModelConfig } from './helmetConfig';

export type Detection = { classId: number; score: number; /** ymin, xmin, ymax, xmax as fractions of the picture. */ box: [number, number, number, number] };

export type HelmetVerdict = {
  /** `helmet`: a helmet on a head. `no-helmet`: a head without one. `unclear`: no head found with enough confidence. */
  status: 'helmet' | 'no-helmet' | 'unclear';
  helmetScore: number;
  noHelmetScore: number;
};

type SsdOutputs = { boxes: ArrayLike<number>; classes: ArrayLike<number>; scores: ArrayLike<number>; count: number };

/** Reads SSD post-processed outputs into detections, dropping padding rows and invalid numbers. */
export function decodeSsd({ boxes, classes, scores, count }: SsdOutputs): Detection[] {
  const total = Math.max(0, Math.min(Math.floor(count), classes.length, scores.length, Math.floor(boxes.length / 4)));
  const result: Detection[] = [];
  for (let i = 0; i < total; i += 1) {
    const score = scores[i];
    const box: [number, number, number, number] = [boxes[i * 4], boxes[i * 4 + 1], boxes[i * 4 + 2], boxes[i * 4 + 3]];
    if (![score, ...box].every(Number.isFinite) || score <= 0) continue;
    result.push({ classId: Math.round(classes[i]), score, box });
  }
  return result;
}

const area = ([ymin, xmin, ymax, xmax]: Detection['box']) => Math.max(0, Math.min(1, ymax) - Math.max(0, ymin)) * Math.max(0, Math.min(1, xmax) - Math.max(0, xmin));

/**
 * The decision. Safety-first: a helmet only counts above a high confidence and when it beats the "no helmet" signal;
 * a confident bare head always blocks; if neither is confident the answer is "unclear" (retake), never "helmet".
 */
export function judgeHelmet(detections: Detection[], config: HelmetModelConfig = HELMET_MODEL): HelmetVerdict {
  const best = (ids: readonly number[]) => detections
    .filter((d) => ids.includes(d.classId) && area(d.box) >= config.minBoxArea)
    .reduce((max, d) => Math.max(max, d.score), 0);
  const helmetScore = best(config.labels.helmet);
  const noHelmetScore = best(config.labels.noHelmet);
  if (helmetScore >= config.thresholds.helmet && helmetScore > noHelmetScore) return { status: 'helmet', helmetScore, noHelmetScore };
  if (noHelmetScore >= config.thresholds.noHelmet) return { status: 'no-helmet', helmetScore, noHelmetScore };
  return { status: 'unclear', helmetScore, noHelmetScore };
}
