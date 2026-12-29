import { BURNED_KCAL_MAX, type IsoDate } from '@foodlog/contracts';

const NUMBER_LINE = /^(\d[\d\s.,'’]*)\s*\p{L}*\.?$/u;

/** One number as an iPhone prints it: "512.3", "512,345", "1 234,5", "1,234.5 kcal". */
function readNumber(line: string): number | null {
  const m = NUMBER_LINE.exec(line);
  if (!m) return null;
  const digits = (m[1] as string).replace(/[\s'’]/g, '');
  const comma = digits.lastIndexOf(',');
  const dot = digits.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) {
    const [group, decimal] = comma > dot ? ['.', ','] : [',', '.'];
    return Number(digits.replaceAll(group, '').replace(decimal, '.'));
  }
  return Number(digits.replace(',', '.'));
}

/**
 * Reads the day's burned calories out of what the shortcut posted. People build the shortcut by hand,
 * so the field name's case is ignored, a single field may have any name, and a list of samples
 * (no grouping by day) is added up. Null when there is no usable number.
 */
export function readBurnedKcal(body: unknown): number | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const fields = Object.entries(body);
  const named = fields.find(([k]) => k.trim().toLowerCase() === 'kcal') ?? (fields.length === 1 ? fields[0] : undefined);
  const value: unknown = named?.[1];
  let kcal: number | null = null;
  if (typeof value === 'number') kcal = value;
  else if (typeof value === 'string') {
    const lines = value.split('\n').map((l) => l.trim()).filter(Boolean);
    const numbers = lines.map(readNumber);
    if (lines.length === 0 || numbers.some((n) => n === null)) return null;
    kcal = numbers.reduce<number>((sum, n) => sum + (n ?? 0), 0);
    // "1,234" alone is over a thousand in English and a crumb in Ukrainian; a day's total is the former.
    if (lines.length === 1 && /^[1-9],\d{3}\D*$/.test(lines[0] as string)) kcal *= 1000;
  }
  if (kcal === null || !Number.isFinite(kcal) || kcal < 0 || kcal > BURNED_KCAL_MAX) return null;
  return Math.round(kcal);
}

/** The calendar date at `at` in a time zone, YYYY-MM-DD. */
export function dateInZone(at: Date, timeZone: string): IsoDate {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}
