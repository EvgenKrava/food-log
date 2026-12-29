import type { KeyboardEvent, PointerEvent } from 'react';
import type { WeightEntry } from '@foodlog/contracts';
import { tr } from './i18n';
import { grams } from './format';
import { dayNumber, weightAt } from './progress';

const W = 320;
const H = 130;
const PAD = 10;

type Props = {
  entries: readonly WeightEntry[];
  goal: number | undefined;
  /** Day number under the finger, null when nobody touches the chart. */
  day: number | null;
  onDay: (day: number | null) => void;
  dayLabel: (day: number) => string;
};

/** Weight over time. A finger (or the arrow keys) moves through the days, and the silhouette follows. */
export function WeightChart({ entries, goal, day, onDay, dayLabel }: Props) {
  const first = entries[0];
  const last = entries.at(-1);
  if (!first || !last || first === last) return null;
  const from = dayNumber(first.date);
  const to = dayNumber(last.date);
  const values = [...entries.map((e) => e.kg), ...(goal === undefined ? [] : [goal])];
  const low = Math.min(...values);
  const span = Math.max(1, Math.max(...values) - low);
  const x = (d: number) => PAD + ((d - from) / (to - from)) * (W - 2 * PAD);
  const y = (kg: number) => PAD + (1 - (kg - low) / span) * (H - 2 * PAD);
  const line = entries.map((e) => `${x(dayNumber(e.date)).toFixed(1)} ${y(e.kg).toFixed(1)}`).join('L');
  const shown = day ?? to;
  const kg = weightAt(entries, shown) ?? last.kg;

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const at = (((e.clientX - box.left) / box.width) * W - PAD) / (W - 2 * PAD);
    onDay(Math.round(from + Math.min(1, Math.max(0, at)) * (to - from)));
  };
  const key = (e: KeyboardEvent) => {
    const next = { ArrowLeft: shown - 1, ArrowDown: shown - 1, ArrowRight: shown + 1, ArrowUp: shown + 1, Home: from, End: to }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    onDay(Math.min(to, Math.max(from, next)));
  };

  return (
    <div
      className="fl-weight"
      role="slider"
      tabIndex={0}
      aria-label={tr('Вага')}
      aria-valuemin={from}
      aria-valuemax={to}
      aria-valuenow={shown}
      aria-valuetext={`${dayLabel(shown)}: ${grams(kg)} ${tr('кг')}`}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }}
      onPointerMove={(e) => (day !== null || e.buttons > 0) && move(e)}
      onPointerUp={() => onDay(null)}
      onPointerCancel={() => onDay(null)}
      onBlur={() => onDay(null)}
      onKeyDown={key}
    >
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        {goal !== undefined && <path className="fl-weight__goal" d={`M${PAD} ${y(goal)}H${W - PAD}`} />}
        <path className="fl-weight__area" d={`M${line}L${x(to)} ${H}L${x(from)} ${H}Z`} />
        <path className="fl-weight__line" d={`M${line}`} />
        {day !== null && <path className="fl-weight__cursor" d={`M${x(shown)} 0V${H}`} />}
        <circle className="fl-weight__dot" cx={x(shown)} cy={y(kg)} r="7" />
      </svg>
      <div className="fl-weight__ends" aria-hidden="true"><span>{dayLabel(from)}</span><span>{dayLabel(to)}</span></div>
    </div>
  );
}
