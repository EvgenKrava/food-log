import type { Sex } from '@foodlog/contracts';

/** Fat and lean mass, each in kg per m² of height, so that short and tall people compare. */
export type BodyShape = { sex: Sex; fat: number; lean: number };

type Point = readonly [x: number, y: number];
/** Half-width at a height for the usual body, and how much it grows with one more kg/m² of fat and of muscle. */
type Row = readonly [x: number, y: number, fat: number, muscle: number];

export const BODY_WIDTH = 220;
export const BODY_HEIGHT = 420;
const MID = BODY_WIDTH / 2;
/** The body the rows are drawn for: BMI 22 with 15% of fat for a man and 27% for a woman. */
const USUAL: Record<Sex, { fat: number; lean: number }> = { male: { fat: 3.3, lean: 18.7 }, female: { fat: 5.9, lean: 16.1 } };

// One side of the body from the top of the head down the arm, back up to the armpit and down the leg.
const MALE: readonly Row[] = [
  [0, 5, 0, 0], [12, 8, 0, 0], [20, 22, 0.05, 0], [20, 37, 0.2, 0.05], [17, 50, 0.4, 0.15], [12, 59, 0.5, 0.6], [12, 70, 0.5, 0.7], [25, 78, 0.45, 0.9],
  [42, 84, 0.45, 1.1], [53, 96, 0.7, 1.6], [57, 118, 0.95, 1.9], [60, 145, 1.35, 1.8], [63, 170, 1.55, 1.6], [67, 196, 1.65, 1.6], [69, 220, 1.6, 1.35],
  [72, 234, 1.6, 1.3], [70, 249, 1.6, 1.3], [64, 253, 1.55, 1.3], [60, 240, 1.5, 1.25], [59, 222, 1.5, 1.25], [54, 196, 1.45, 1.1], [48, 168, 1.35, 1], [43, 140, 1.1, 1], [39, 122, 0.75, 1],
  [36, 140, 1.0, 0.95], [33, 165, 1.4, 0.35], [34, 188, 1.45, 0.3], [37, 208, 1.1, 0.4], [38, 235, 0.75, 0.7], [34, 270, 0.55, 0.8], [28, 303, 0.35, 0.35],
  [29, 330, 0.4, 0.6], [24, 362, 0.25, 0.3], [18, 388, 0.12, 0.05], [20, 402, 0.1, 0.05], [26, 412, 0.1, 0.05], [18, 417, 0.1, 0.05], [8, 415, 0, 0],
  [8, 402, 0, 0], [9, 385, 0, 0], [7, 340, -0.1, -0.15], [9, 305, -0.15, 0], [6, 265, -0.2, -0.1], [3, 232, -0.1, -0.05], [0, 222, 0, 0],
];
const FEMALE: readonly Row[] = [
  [0, 8, 0, 0], [12, 11, 0, 0], [19, 25, 0.05, 0], [18, 39, 0.2, 0.05], [14, 52, 0.4, 0.14], [9, 61, 0.45, 0.54], [9, 73, 0.45, 0.63], [20, 81, 0.4, 0.81],
  [35, 87, 0.45, 0.99], [44, 98, 0.7, 1.44], [48, 120, 0.95, 1.71], [53, 145, 1.25, 1.62], [59, 170, 1.4, 1.44], [65, 196, 1.45, 1.44], [69, 220, 1.4, 1.22],
  [72, 233, 1.4, 1.17], [70, 247, 1.4, 1.17], [65, 250, 1.35, 1.17], [61, 238, 1.3, 1.12], [60, 221, 1.3, 1.12], [56, 196, 1.25, 0.99], [48, 168, 1.2, 0.9], [38, 140, 0.95, 0.9], [33, 122, 0.75, 0.9],
  [33, 136, 0.9, 0.85], [26, 163, 1.25, 0.32], [31, 188, 1.3, 0.27], [40, 212, 1.05, 0.36], [41, 236, 0.85, 0.63], [35, 270, 0.6, 0.72], [27, 303, 0.35, 0.32],
  [27, 330, 0.4, 0.54], [21, 362, 0.25, 0.27], [15, 388, 0.12, 0.05], [17, 402, 0.1, 0.05], [22, 412, 0.1, 0.05], [15, 417, 0.1, 0.05], [6, 415, 0, 0],
  [6, 402, 0, 0], [7, 385, 0, 0], [6, 340, -0.1, -0.14], [7, 305, -0.15, 0], [4, 265, -0.15, -0.09], [2, 234, -0.05, -0.05], [0, 226, 0, 0],
];

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * How far the body is from the usual one. Drawn stronger than in life, so that a few kilos are
 * visible; past the limits the drawing stops changing, it would no longer look like a person.
 */
function growth({ sex, fat, lean }: BodyShape): { fat: number; muscle: number } {
  const f = clamp(fat - USUAL[sex].fat, -3, 20);
  const m = clamp(lean - USUAL[sex].lean, -5, 8);
  return { fat: f > 0 ? f * 2 * (1 - f / 45) : f * 1.5, muscle: m * 1.6 };
}

function outline(shape: BodyShape): Point[] {
  const by = growth(shape);
  const side = (shape.sex === 'female' ? FEMALE : MALE).map(
    ([x, y, fat, muscle]): Point => [x === 0 ? 0 : Math.max(1, x + fat * by.fat + muscle * by.muscle), y],
  );
  const right = side.map(([x, y]): Point => [MID + x, y]);
  const left = side.slice(1, -1).reverse().map(([x, y]): Point => [MID - x, y]);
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

/** Lines of the muscles, and how visible they are: 0 under a layer of fat, up to 1 on a lean trained body. */
export function muscleLines(shape: BodyShape): { path: string; strength: number } {
  const by = growth(shape);
  const pct = (100 * shape.fat) / (shape.fat + shape.lean);
  const male = shape.sex === 'male';
  const lean = clamp(((male ? 23 : 31) - pct) / 11, 0, 1);
  const trained = clamp((shape.lean - USUAL[shape.sex].lean + 2.5) / 5, 0, 1);
  const chest = (male ? 39 : 33) + 0.75 * by.fat + 0.95 * by.muscle;
  const waist = (male ? 33 : 26) + 1.3 * by.fat + 0.35 * by.muscle;
  const thigh = (male ? 34 : 35) + 0.55 * by.fat + 0.8 * by.muscle;
  const both = (draw: (x: (v: number) => string) => string) => draw((v) => (MID + v).toFixed(1)) + draw((v) => (MID - v).toFixed(1));
  const path = [
    male ? both((x) => `M${x(2)} 126C${x(chest * 0.3)} 133 ${x(chest * 0.72)} 131 ${x(chest * 0.86)} 114`) : '',
    both((x) => `M${x(5)} 86Q${x(chest * 0.45)} 84 ${x(chest * 0.8)} 81`),
    `M${MID} ${male ? 134 : 140}V${male ? 194 : 190}`,
    both((x) => [148, 163, 178].map((y) => `M${x(4)} ${y}Q${x(waist * 0.25)} ${y + 2} ${x(waist * 0.42)} ${y - 2}`).join('')),
    both((x) => `M${x(waist * 0.55)} 142Q${x(waist * 0.6)} 168 ${x(waist * 0.5)} 190`),
    both((x) => `M${x(waist * 0.92)} 192Q${x(waist * 0.6)} 206 ${x(11)} 218`),
    both((x) => `M${x(thigh * 0.62)} 245Q${x(thigh * 0.7)} 270 ${x(thigh * 0.5)} 290`),
  ].join('');
  return { path, strength: lean * trained };
}
