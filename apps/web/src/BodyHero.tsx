import { useEffect, useId, useMemo } from 'react';
import type { Sex } from '@foodlog/contracts';
import { tr } from './i18n';
import { grams } from './format';
import { BODY_HEIGHT, BODY_WIDTH, bmiOf, bodyPath } from './body';
import { goalShare } from './progress';
import { useTween } from './useTween';

/** Shown until height and sex are known. */
const DEFAULT_HEIGHT = 172;

type Props = {
  sex: Sex | undefined;
  heightCm: number | undefined;
  /** The weight to show: the latest one, or the one under the finger on the chart. */
  kg: number | null;
  start: number | null;
  goal: number | undefined;
  /** The finger is on the chart: follow it at once, without easing. */
  scrubbing: boolean;
  label: string;
  note: string;
};

/** The green top of the progress screen: a body that changes with the weight and fills up on the way to the goal. */
export function BodyHero({ sex = 'male', heightCm = DEFAULT_HEIGHT, kg, start, goal, scrubbing, label, note }: Props) {
  const clip = useId();
  const target = kg ?? 22 * (heightCm / 100) ** 2;
  const { value, replay } = useTween(target, scrubbing ? 0 : 1100);
  const canReplay = start !== null && kg !== null && Math.abs(start - kg) >= 0.05;

  // Opening the screen plays the way from the first weight to the current one.
  useEffect(() => {
    if (canReplay && !scrubbing) replay(start);
  }, [start === null]);

  const path = useMemo(() => bodyPath({ sex, bmi: bmiOf(value, heightCm) }), [sex, value, heightCm]);
  const goalPath = useMemo(
    () => (goal === undefined ? null : bodyPath({ sex, bmi: bmiOf(goal, heightCm) })),
    [sex, goal, heightCm],
  );
  const share = goal !== undefined && start !== null && kg !== null ? goalShare(start, value, goal) : null;
  const level = BODY_HEIGHT * (1 - (share ?? 0));

  return (
    <header className="ot-hero fl-body-hero">
      <div className="ot-hero__bar"><h1 className="fl-hero-title">{tr('Прогрес')}</h1></div>
      <div className="ot-hero__body">
        <div className="ot-hero__text">
          <p className="ot-hero__label">{label}</p>
          <p className="ot-hero__value">{kg === null ? '–' : grams(value)} <small>{tr('кг')}</small></p>
          <p className="ot-hero__note">{note}</p>
          {share !== null && (
            <p className="fl-body-share"><b>{Math.round(share * 100)}%</b> {tr('шляху до цілі')}</p>
          )}
        </div>
        <button className="fl-body" type="button" disabled={!canReplay} aria-label={tr('Показати шлях з початку')} onClick={() => start !== null && replay(start)}>
          <svg viewBox={`-20 0 ${BODY_WIDTH + 40} ${BODY_HEIGHT}`} aria-hidden="true">
            <clipPath id={clip}><path d={path} /></clipPath>
            <path d={path} fill="#fff8f1" />
            {share !== null && share > 0 && (
              <g clipPath={`url(#${clip})`}>
                <path className="fl-body__wave" d={`M-140 ${level}q30 -9 60 0t60 0 60 0 60 0 60 0 60 0 60 0 60 0V${BODY_HEIGHT + 10}H-140z`} fill="#ffb224" />
              </g>
            )}
            {goalPath && <path d={goalPath} fill="none" stroke="#0b5c3b" strokeWidth="2.5" strokeDasharray="2 7" strokeLinecap="round" />}
          </svg>
        </button>
      </div>
    </header>
  );
}
