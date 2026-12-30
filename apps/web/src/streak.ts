import { useQuery, type QueryClient } from '@tanstack/react-query';
import { api } from './api';
import { localDate, shiftDate } from './format';
import { streak } from './progress';

/** The most days `/stats` gives in one request. */
export const DAYS_LOADED = 31;
const before = (date: string) => shiftDate(date, -1);

export const statsQuery = (today: string) => {
  const from = shiftDate(today, -(DAYS_LOADED - 1));
  return { queryKey: ['stats', from, today], queryFn: () => api.stats(from, today) };
};

/** Days in a row that end on `last`, read window by window until the first gap. */
export async function countBack(last: string, loggedDays: (from: string, to: string) => Promise<ReadonlySet<string>>): Promise<number> {
  let n = 0;
  for (let to = last; ; to = shiftDate(to, -DAYS_LOADED)) {
    const logged = await loggedDays(shiftDate(to, -(DAYS_LOADED - 1)), to);
    if (!logged.has(to)) return n;
    const row = streak(logged, to, before);
    n += row;
    if (row < DAYS_LOADED) return n;
  }
}

const loggedDays = async (from: string, to: string) => new Set((await api.stats(from, to)).days.map((d) => d.date));

export type Streak = { days: number; today: boolean; logged: ReadonlySet<string> };

/** Days in a row with food in the diary; null while loading. Older months are read only when the last one has no gaps. */
export function useStreak(): Streak | null {
  const today = localDate();
  const recent = useQuery(statsQuery(today));
  const logged = new Set(recent.data?.days.map((d) => d.date) ?? []);
  const row = streak(logged, today, before);
  const start = shiftDate(today, -(DAYS_LOADED - 1));
  const full = logged.has(start) && row >= DAYS_LOADED - 1;
  const older = useQuery({
    queryKey: ['streak', start],
    queryFn: () => countBack(before(start), loggedDays),
    enabled: full,
    staleTime: Infinity,
  });
  if (!recent.data || (full && older.isPending)) return null;
  return { days: row + (full ? (older.data ?? 0) : 0), today: logged.has(today), logged };
}

/** After food was added, changed or removed on `date`. */
export async function refreshDay(qc: QueryClient, date: string): Promise<void> {
  void qc.invalidateQueries({ queryKey: ['stats'] });
  if (date !== localDate()) void qc.invalidateQueries({ queryKey: ['streak'] });
  await qc.invalidateQueries({ queryKey: ['day', date] });
}
