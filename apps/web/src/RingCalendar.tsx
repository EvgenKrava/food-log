import type { Nutrients, Targets } from '@foodlog/contracts';
import { activeLocale, intlTag } from './i18n';
import { MacroRings } from './MacroRings';
import { MACROS } from './macros';
import { kcalText } from './components';
import { shiftDate } from './format';
import { navigate } from './router';

const weekday = (date: string) => (new Date(`${date}T12:00:00`).getDay() + 6) % 7;

type Props = { from: string; today: string; totals: ReadonlyMap<string, Nutrients>; targets: Targets };

/** Whole weeks of small macro rings, one per day. A day opens in the diary. */
export function RingCalendar({ from, today, totals, targets }: Props) {
  // Starts on the first Monday inside the loaded days, so no day is drawn empty for lack of data.
  const start = shiftDate(from, (7 - weekday(from)) % 7);
  const days: string[] = [];
  for (let d = start; d <= today || weekday(d) !== 0; d = shiftDate(d, 1)) days.push(d);
  const text = (date: string, opts: Intl.DateTimeFormatOptions) => new Date(`${date}T12:00:00`).toLocaleDateString(intlTag(activeLocale()), opts);
  return (
    <div className="fl-cal">
      {days.slice(0, 7).map((d) => <span key={d} className="fl-cal__head" aria-hidden="true">{text(d, { weekday: 'short' })}</span>)}
      {days.map((d) => {
        const day = totals.get(d);
        const to = d === today ? '/' : `/?date=${d}`;
        if (d > today) return <span key={d} className="fl-cal__day fl-cal__day--later" aria-hidden="true">{Number(d.slice(8))}</span>;
        return (
          <a key={d} href={to} className={d === today ? 'fl-cal__day is-today' : 'fl-cal__day'} aria-label={`${text(d, { day: 'numeric', month: 'long' })}: ${kcalText(day?.kcal ?? 0)}`} onClick={(e) => { e.preventDefault(); navigate(to); }}>
            <MacroRings rings={MACROS.map(({ key, color }) => ({ key, color, share: day && targets[key] ? day[key] / targets[key] : 0 }))} />
            <span>{Number(d.slice(8))}</span>
          </a>
        );
      })}
    </div>
  );
}
