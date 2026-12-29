import type { Sex } from '@foodlog/contracts';

export type BodyShape = { sex: Sex; bmi: number };

type Point = readonly [x: number, y: number];
/** Half-width at a height for BMI 22, and how much it grows with one more BMI point. */
type Row = readonly [x: number, y: number, grow: number];

export const BODY_WIDTH = 220;
export const BODY_HEIGHT = 420;
const BASE_BMI = 22;
/** Outside of these the drawing stops changing: it would no longer look like a person. */
const BMI_MIN = 16;
const BMI_MAX = 42;

export const bmiOf = (kg: number, heightCm: number): number => kg / (heightCm / 100) ** 2;

// One side of the body from the top of the head down the arm, back up to the armpit and down the leg.
const MALE: readonly Row[] = [
  [0, 5, 0], [12, 8, 0], [20, 22, 0.05], [20, 37, 0.2], [17, 50, 0.4], [12, 59, 0.5], [12, 70, 0.5], [25, 78, 0.45],
  [42, 84, 0.45], [53, 96, 0.7], [57, 118, 0.95], [60, 145, 1.35], [63, 170, 1.55], [67, 196, 1.65], [69, 220, 1.6],
  [72, 234, 1.6], [70, 249, 1.6], [64, 253, 1.55], [60, 240, 1.5], [59, 222, 1.5], [54, 196, 1.45], [48, 168, 1.35], [43, 140, 1.1], [39, 122, 0.75],
  [36, 140, 1.0], [33, 165, 1.4], [34, 188, 1.45], [37, 208, 1.1], [38, 235, 0.75], [34, 270, 0.55], [28, 303, 0.35],
  [29, 330, 0.4], [24, 362, 0.25], [18, 388, 0.12], [20, 402, 0.1], [26, 412, 0.1], [18, 417, 0.1], [8, 415, 0],
  [8, 402, 0], [9, 385, 0], [7, 340, -0.1], [9, 305, -0.15], [6, 265, -0.2], [3, 232, -0.1], [0, 222, 0],
];
const FEMALE: readonly Row[] = [
  [0, 8, 0], [12, 11, 0], [19, 25, 0.05], [18, 39, 0.2], [14, 52, 0.4], [9, 61, 0.45], [9, 73, 0.45], [20, 81, 0.4],
  [35, 87, 0.45], [44, 98, 0.7], [48, 120, 0.95], [53, 145, 1.25], [59, 170, 1.4], [65, 196, 1.45], [69, 220, 1.4],
  [72, 233, 1.4], [70, 247, 1.4], [65, 250, 1.35], [61, 238, 1.3], [60, 221, 1.3], [56, 196, 1.25], [48, 168, 1.2], [38, 140, 0.95], [33, 122, 0.75],
  [33, 136, 0.9], [26, 163, 1.25], [31, 188, 1.3], [40, 212, 1.05], [41, 236, 0.85], [35, 270, 0.6], [27, 303, 0.35],
  [27, 330, 0.4], [21, 362, 0.25], [15, 388, 0.12], [17, 402, 0.1], [22, 412, 0.1], [15, 417, 0.1], [6, 415, 0],
  [6, 402, 0], [7, 385, 0], [6, 340, -0.1], [7, 305, -0.15], [4, 265, -0.15], [2, 234, -0.05], [0, 226, 0],
];

function outline({ sex, bmi }: BodyShape): Point[] {
  const extra = Math.min(BMI_MAX, Math.max(BMI_MIN, bmi)) - BASE_BMI;
  // Drawn stronger than in life, so that a few kilos are visible; it slows down towards the maximum.
  const t = extra > 0 ? extra * 1.6 * (1 - extra / 45) : extra * 1.2;
  const side = (sex === 'female' ? FEMALE : MALE).map(([x, y, grow]): Point => [x === 0 ? 0 : Math.max(1, x + grow * t), y]);
  const mid = BODY_WIDTH / 2;
  const right = side.map(([x, y]): Point => [mid + x, y]);
  const left = side.slice(1, -1).reverse().map(([x, y]): Point => [mid - x, y]);
  return [...right, ...left];
}

/** The front view of a person as one closed smooth SVG path. */
export function bodyPath(shape: BodyShape): string {
  const pts = outline(shape);
  const at = (i: number): Point => pts[(i + pts.length) % pts.length] ?? [0, 0];
  const n = (v: number) => v.toFixed(1);
  const curves = pts.map((p, i) => {
    const [prev, next, after] = [at(i - 1), at(i + 1), at(i + 2)];
    const c1 = [p[0] + (next[0] - prev[0]) / 6, p[1] + (next[1] - prev[1]) / 6] as const;
    const c2 = [next[0] - (after[0] - p[0]) / 6, next[1] - (after[1] - p[1]) / 6] as const;
    return `C${n(c1[0])} ${n(c1[1])} ${n(c2[0])} ${n(c2[1])} ${n(next[0])} ${n(next[1])}`;
  });
  return `M${n(at(0)[0])} ${n(at(0)[1])}${curves.join('')}Z`;
}
