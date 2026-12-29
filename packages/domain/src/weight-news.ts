import type { Goal, IsoDate, WeightEntry } from '@foodlog/contracts';

const HEALTHY_BMI_FROM = 18.5;
const round1 = (n: number) => Math.round(n * 10) / 10;

export type WeightNews = {
  date: IsoDate;
  kg: number;
  /** The weigh-in before this one and the change since it; null for the very first. */
  since: { date: IsoDate; change: number } | null;
  /** The first weigh-in on record, when it is an earlier one than `since`. */
  start: { date: IsoDate; change: number } | null;
  /** Kilograms still to go to the goal weight, always positive; 0 when reached; null without a goal. */
  toGoal: number | null;
  /** Whether the change goes where the person wants. `unknown` when they never said. */
  trend: 'closer' | 'away' | 'same' | 'unknown';
  /** Losing more here is not something to cheer for. */
  underweight: boolean;
};

type Wishes = { goal: Goal; heightCm: number; goalWeightKg?: number | undefined };

/** What a new weigh-in means for the person: the numbers behind the assistant's reaction. */
export function weightNews(
  entries: readonly WeightEntry[],
  date: IsoDate,
  wishes: Wishes | null,
): WeightNews | null {
  const sorted = entries.toSorted((a, b) => a.date.localeCompare(b.date));
  const now = sorted.find((e) => e.date === date);
  if (!now) return null;
  const earlier = sorted.filter((e) => e.date < date);
  const previous = earlier.at(-1);
  const first = earlier[0];
  const since = previous && { date: previous.date, change: round1(now.kg - previous.kg) };
  const target = wishes?.goalWeightKg;

  // Which way is good: towards the goal weight when there is one (judged from where they were), else the goal.
  let wanted = 0;
  if (target !== undefined && previous) wanted = Math.sign(round1(target - previous.kg));
  else if (wishes) wanted = { lose: -1, maintain: 0, gain: 1 }[wishes.goal];

  // A goal counts as reached at or past it, on the side the person was heading to.
  const left = target === undefined ? null : round1(target - now.kg);
  const reached = left !== null && (left === 0 || (wanted !== 0 && Math.sign(left) === -wanted));

  let trend: WeightNews['trend'] = 'unknown';
  if (since?.change === 0) trend = 'same';
  else if (since && wanted !== 0) trend = Math.sign(since.change) === wanted ? 'closer' : 'away';

  return {
    date,
    kg: now.kg,
    since: since ?? null,
    start: first && first !== previous ? { date: first.date, change: round1(now.kg - first.kg) } : null,
    toGoal: left === null ? null : reached ? 0 : Math.abs(left),
    trend,
    underweight: wishes !== null && now.kg / (wishes.heightCm / 100) ** 2 < HEALTHY_BMI_FROM,
  };
}
