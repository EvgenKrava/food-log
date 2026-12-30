import type { Sex } from '@foodlog/contracts';

/** Fat and lean mass, each in kg per m² of height, so that short and tall people compare. */
export type BodyShape = { sex: Sex; fat: number; lean: number };
export type BodyDrawing = {
  /** The whole body as one closed smooth outline. */
  outline: string;
  /** Tapered shadows every body has: collarbones, navel, knees, fingers. */
  details: string;
  /** Tapered shadows of the muscles. */
  muscles: string;
  /** How visible the muscles are: 0 under a layer of fat, up to 1 on a lean trained body. */
  definition: number;
};

type Point = readonly [x: number, y: number];
/** Half of the body from the crown down the arm, back up to the armpit, and down the leg to the crotch. */
type Part = 'head' | 'shoulder' | 'armOut' | 'hand' | 'armIn' | 'torso' | 'legOut' | 'foot' | 'legIn';
type Figure = Readonly<Record<Part, readonly Point[]>>;

export const BODY_WIDTH = 220;
export const BODY_HEIGHT = 420;
const MID = BODY_WIDTH / 2;
const PARTS: readonly Part[] = ['head', 'shoulder', 'armOut', 'hand', 'armIn', 'torso', 'legOut', 'foot', 'legIn'];

/** The bodies as drawn below: BMI 22 with 15% of fat for a man and 27% for a woman. */
const USUAL: Record<Sex, { fat: number; lean: number }> = { male: { fat: 3.3, lean: 18.7 }, female: { fat: 5.9, lean: 16.1 } };

const MALE: Figure = {
  head: [[0, 4], [8.5, 5.6], [15, 11], [18.6, 20.5], [19, 28], [21.4, 27.5], [22.2, 32], [20.6, 39], [18.4, 41], [17.2, 47], [13.5, 54.5], [11.8, 58.5], [12, 65], [13, 71]],
  shoulder: [[18, 76], [28, 80], [39, 83], [48, 87.5], [54.5, 96]],
  armOut: [[57.5, 107], [57.5, 118], [56.3, 129], [58, 141], [58.2, 154], [57.4, 166], [61, 177], [62.3, 189], [60.8, 203], [58.8, 216], [59, 223]],
  hand: [[62.5, 231], [65, 243], [64.8, 256], [62.5, 266], [59, 269.5], [55.5, 266], [54.5, 254], [53.6, 246], [51.5, 252], [48.6, 252.5], [48, 244], [50, 232]],
  armIn: [[51.2, 222], [50, 213], [47.6, 200], [45.6, 187], [46.4, 174], [45.4, 164], [44, 150], [42.4, 136], [40.8, 124], [39.8, 119]],
  torso: [[40.6, 126], [39.6, 138], [36.8, 152], [34, 167], [33.4, 178], [34.8, 190], [36.6, 202]],
  legOut: [[38.4, 215], [39.8, 231], [39.4, 250], [36.6, 271], [32, 289], [29, 301], [28.8, 311], [27.6, 320], [29.8, 332], [30, 346], [27, 363], [22.6, 380], [20.6, 390], [21.4, 396], [20.6, 402]],
  foot: [[24, 407.5], [29.5, 412.5], [28.5, 417], [19, 418], [11, 417.5], [9.2, 411]],
  legIn: [[10, 403], [9.6, 396], [11, 387], [9.2, 366], [6.8, 349], [7.6, 334], [10, 319], [9.4, 307], [8.2, 296], [5.8, 282], [3.8, 262], [2, 243], [1.2, 231], [0, 226]],
};
const FEMALE: Figure = {
  head: [[0, 7], [8.2, 8.6], [14.4, 14], [17.7, 23.5], [18, 31], [20, 30.5], [20.6, 35], [19.2, 41], [17.2, 43], [15.6, 49], [11.4, 56.5], [9.4, 60], [9.2, 67], [9.8, 74]],
  shoulder: [[14, 79], [23, 83], [32, 85.5], [40, 89.5], [45.5, 97.5]],
  armOut: [[48, 108], [48.2, 119], [48.2, 131], [50, 144], [51.6, 156], [53, 168], [57, 179], [59.4, 191], [60.2, 204], [60.4, 217], [61.2, 224]],
  hand: [[64.4, 231.5], [66.8, 243], [66.8, 255], [65, 264.5], [62, 268], [58.8, 265], [57.8, 253], [56.8, 246], [54.8, 251.5], [52.2, 251.5], [51.8, 243.5], [53.4, 232]],
  armIn: [[54, 223], [52.4, 214], [49.2, 201], [46, 188], [44.8, 175], [42.8, 165], [40, 151], [37, 137], [34.6, 125], [33.6, 120]],
  torso: [[35.2, 127], [34.6, 136], [30.6, 148], [26.8, 161], [26.6, 171], [30.4, 184], [35.6, 197]],
  legOut: [[39.6, 211], [41.8, 227], [41.4, 246], [38, 268], [32.4, 287], [28.6, 300], [28, 311], [26.6, 320], [28, 333], [27.8, 346], [24.6, 363], [20, 381], [18, 391], [18.6, 396.5], [17.8, 402]],
  foot: [[20.6, 407.5], [25.4, 412.5], [24.6, 417], [16.4, 418], [9.6, 417.5], [8, 411]],
  legIn: [[8.6, 403], [8.2, 396], [9.4, 387], [8, 366], [5.8, 349], [6.4, 334], [8.6, 319], [8, 307], [6.6, 296], [4.4, 282], [2.6, 262], [1.4, 245], [1, 236], [0, 231]],
};

/** How far the outline moves out at a height, per unit of growth: [y, by fat, by muscle]. */
type Growth = readonly (readonly [y: number, fat: number, muscle: number])[];
const LEG_IN: Growth = [[226, 0, 0], [240, -0.1, -0.05], [265, -0.2, -0.1], [290, -0.15, -0.12], [306, -0.12, 0], [345, -0.1, -0.2], [385, 0, 0]];
const ARM_OUT: Growth = [[97, 0.7, 1.6], [118, 0.95, 1.9], [145, 1.35, 1.85], [168, 1.65, 1.55], [188, 1.7, 1.65], [220, 1.65, 1.3], [270, 1.65, 1.25]];
const HAND: Growth = [[220, 1.65, 1.25]];
const TORSO: Growth = [[119, 0.75, 1], [140, 1, 0.95], [165, 1.55, 0.35], [184, 1.6, 0.3], [204, 1.25, 0.4]];
const LEG_OUT: Growth = [[210, 1.1, 0.45], [235, 0.8, 0.75], [270, 0.6, 0.85], [303, 0.35, 0.35], [320, 0.35, 0.35], [340, 0.4, 0.6], [362, 0.25, 0.3], [388, 0.12, 0.05]];
const GROWTH: Record<Part, Growth> = {
  head: [[20, 0, 0], [38, 0.18, 0.03], [47, 0.34, 0.12], [58, 0.52, 0.55], [71, 0.5, 0.75]],
  shoulder: [[76, 0.45, 0.85], [84, 0.45, 1.1], [97, 0.7, 1.6]],
  armOut: ARM_OUT,
  hand: HAND,
  armIn: [[119, 0.75, 1], [140, 1.1, 1], [168, 1.5, 1], [196, 1.55, 1.05], [222, 1.6, 1.2]],
  torso: TORSO,
  legOut: LEG_OUT,
  foot: [[400, 0.08, 0.05]],
  legIn: LEG_IN,
};

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Reads a table sorted by its first column, with straight lines between the rows. */
function between(rows: Growth, y: number): { fat: number; muscle: number } {
  const next = rows.findIndex((r) => r[0] >= y);
  const b = rows[next === -1 ? rows.length - 1 : next] ?? [0, 0, 0];
  const a = next > 0 ? (rows[next - 1] ?? b) : b;
  const k = a === b || b[0] === a[0] ? 0 : clamp((y - a[0]) / (b[0] - a[0]), 0, 1);
  return a === b ? { fat: b[1], muscle: b[2] } : { fat: a[1] + (b[1] - a[1]) * k, muscle: a[2] + (b[2] - a[2]) * k };
}

/**
 * How far the body is from the usual one. Drawn stronger than in life, so that a few kilos are
 * visible; past the limits the drawing stops changing, it would no longer look like a person.
 */
function growth({ sex, fat, lean }: BodyShape): { fat: number; muscle: number } {
  const f = clamp(fat - USUAL[sex].fat, -3, 20);
  const m = clamp(lean - USUAL[sex].lean, -5, 8);
  return { fat: f > 0 ? f * 2 * (1 - f / 45) : f * 1.5, muscle: m * 1.6 };
}

const n = (v: number) => v.toFixed(1);

/** A closed smooth curve through the points (Catmull-Rom as Béziers). */
function smooth(pts: readonly Point[]): string {
  const at = (i: number): Point => pts[(i + pts.length) % pts.length] ?? [0, 0];
  const curves = pts.map((p, i) => {
    const [prev, next, after] = [at(i - 1), at(i + 1), at(i + 2)];
    const c1 = [p[0] + (next[0] - prev[0]) / 6, p[1] + (next[1] - prev[1]) / 6] as const;
    const c2 = [next[0] - (after[0] - p[0]) / 6, next[1] - (after[1] - p[1]) / 6] as const;
    return `C${n(c1[0])} ${n(c1[1])} ${n(c2[0])} ${n(c2[1])} ${n(next[0])} ${n(next[1])}`;
  });
  return `M${n(at(0)[0])} ${n(at(0)[1])}${curves.join('')}Z`;
}

/** A shadow on both sides of the body: a curve from `a` to `b` bent towards `via`, thick in the middle and sharp at the ends. */
function shadow(a: Point, via: Point, b: Point, thick: number): string {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const long = Math.hypot(dx, dy) || 1;
  const back: Point = [via[0] + (dy / long) * 2 * thick, via[1] - (dx / long) * 2 * thick];
  const side = (s: 1 | -1) => {
    const p = ([x, y]: Point) => `${n(MID + s * x)} ${n(y)}`;
    return `M${p(a)}Q${p(via)} ${p(b)}Q${p(back)} ${p(a)}Z`;
  };
  return side(1) + side(-1);
}

export function drawBody(shape: BodyShape): BodyDrawing {
  const male = shape.sex === 'male';
  const by = growth(shape);
  const figure = male ? MALE : FEMALE;
  const moved = (part: Part, [x, y]: Point): Point => {
    if (x === 0) return [0, y];
    const g = between(GROWTH[part], y);
    return [Math.max(0.8, x + g.fat * by.fat + g.muscle * by.muscle), y];
  };
  const side = PARTS.flatMap((part) => figure[part].map((p) => moved(part, p)));
  const outline = smooth([
    ...side.map(([x, y]): Point => [MID + x, y]),
    ...side.slice(1, -1).reverse().map(([x, y]): Point => [MID - x, y]),
  ]);

  /** Where the outline of a part is at a height, so that the shadows follow the body. */
  const edge = (part: Part, y: number): number => {
    const pts = [...figure[part]].sort((p, q) => p[1] - q[1]);
    const next = Math.max(1, pts.findIndex((p) => p[1] >= y));
    const [a, b] = [pts[next - 1] ?? [0, 0], pts[next] ?? pts.at(-1) ?? [0, 0]];
    const k = b[1] === a[1] ? 0 : clamp((y - a[1]) / (b[1] - a[1]), 0, 1);
    return moved(part, [a[0] + (b[0] - a[0]) * k, y])[0];
  };
  const down = male ? 0 : 3;
  const chest = edge('torso', 127);
  const waist = edge('torso', 170);
  const hip = edge('torso', 197);
  const arm = (y: number, k: number) => edge('armIn', y) * (1 - k) + edge('armOut', y) * k;
  const leg = (y: number, k: number) => edge('legIn', y) * (1 - k) + edge('legOut', y) * k;
  const wrist = edge('armIn', 222) - (figure.armIn[0]?.[0] ?? 0);
  const palm = (x: number) => x + (male ? 0 : 2.4) + wrist;

  const details = [
    shadow([4, 86 + down], [chest * 0.45, 83 + down], [chest * 0.92, 84.5 + down], -1),
    shadow([11, 62 + down], [8, 74 + down], [3, 84 + down], 0.8),
    // the chest: the lower edge of the pectorals, or of the breasts
    male
      ? shadow([3, 128], [chest * 0.5, 138], [chest * 0.93, 119], 1.5)
      : shadow([4, 131], [chest * 0.5, 146], [chest * 0.96, 126], 1.9),
    shadow([0, 181], [2.6, 184.5], [0, 188], 1.1),
    shadow([hip * 0.93, 199], [hip * 0.62, 213], [6, 224 + down], 1),
    shadow([leg(304, 0.2), 303], [leg(312, 0.5), 317], [leg(304, 0.8), 303], 1.1),
    shadow([arm(165, 0.08), 166], [arm(167, 0.35), 169], [arm(166, 0.6), 166], 0.8),
    shadow([palm(57.6), 246], [palm(58.2), 256], [palm(58.4), 267], 0.5),
    shadow([palm(60.8), 246], [palm(61.6), 256], [palm(61.4), 266], 0.5),
    shadow([male ? 14.5 : 12.6, 412], [male ? 14.6 : 12.7, 415], [male ? 14.5 : 12.6, 418], 0.5),
    shadow([male ? 19 : 16.5, 411.5], [male ? 19.4 : 16.9, 415], [male ? 19.6 : 17, 418], 0.5),
  ].join('');

  const muscles = [
    // chest and shoulders
    male ? shadow([3, 128], [chest * 0.5, 140], [chest * 0.95, 118], 2.4) : '',
    male ? shadow([0.4, 92], [1.6, 110], [0.4, 129], 0.8) : '',
    shadow([chest * 0.94, 118 + down], [chest * 0.98, 101 + down], [chest * 0.7, 88 + down], 1.2),
    shadow([arm(122, 0.12), 121 + down], [arm(130, 0.55), 141], [arm(124, 0.9), 122], 1.3),
    // arms
    shadow([arm(136, 0.72), 135], [arm(150, 0.82), 150], [arm(164, 0.66), 163], 1),
    shadow([arm(172, 0.5), 172], [arm(188, 0.62), 188], [arm(208, 0.5), 209], 1),
    // the ribs' edge, the side muscles, the abdominals
    ...[139, 147, 155].map((y) => shadow([edge('torso', y) * 0.97, y - 3], [edge('torso', y) * 0.88, y + 3], [edge('torso', y) * 0.72, y + 2], 0.9)),
    shadow([0.3, 135 + down], [1.5, 165], [0.3, 204], 0.8),
    shadow([waist * 0.6, 137 + down], [waist * 0.68, 172], [waist * 0.42, 208], 1.1),
    ...[148, 161, 174].map((y) => shadow([1.5, y], [waist * 0.3, y + 3.5], [waist * 0.57, y - 1], 1)),
    shadow([hip * 0.95, 197], [hip * 0.64, 212], [7, 223 + down], 1.8),
    // legs
    shadow([leg(236, 0.62), 234], [leg(262, 0.84), 262], [leg(290, 0.72), 291], 1.3),
    shadow([leg(250, 0.3), 246], [leg(272, 0.3), 270], [leg(296, 0.42), 295], 1.1),
    shadow([leg(296, 0.08), 285], [leg(300, 0.2), 301], [leg(298, 0.42), 296], 1.4),
    shadow([leg(328, 0.3), 326], [leg(346, 0.2), 346], [leg(368, 0.42), 368], 1.2),
    shadow([leg(328, 0.75), 328], [leg(346, 0.82), 346], [leg(366, 0.68), 366], 1),
  ].join('');

  const pct = (100 * shape.fat) / (shape.fat + shape.lean);
  const lean = clamp(((male ? 24 : 32) - pct) / 12, 0, 1);
  const trained = clamp((shape.lean - USUAL[shape.sex].lean + 2.5) / 5, 0, 1);
  return { outline, details, muscles, definition: lean * trained };
}
