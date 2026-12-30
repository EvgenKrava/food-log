import { useEffect, useId, useMemo } from 'react';
import type { Sex } from '@foodlog/contracts';
import { tr } from './i18n';
import { grams } from './format';
import { BODY_HEIGHT, BODY_WIDTH, drawBody } from './body';
import { goalShare } from './progress';
import { useTween } from './useTween';

/** Darker towards the edge, [stroke width, opacity], so that the body looks round and not cut out of paper. */
const ROUNDING = [[18, 0.1], [11, 0.12], [5, 0.14]] as const;

type Props = {
  sex: Sex;
  heightCm: number;
  /** The weight to show: the latest one, or the one under the finger on the chart. */
  kg: number | null;
  /** What of the weight is not fat, kg. */
  lean: number;
  start: number | null;
  startLean: number;
  goal: number | undefined;
  goalLean: number;
  /** The finger is on the chart or on the body fat slider: follow it at once, without easing. */
  scrubbing: boolean;
  label: string;
  note: string;
};

/** The green top of the progress screen: a body that changes with fat and muscle and fills up on the way to the goal. */
export function BodyHero({ sex, heightCm, kg, lean, start, startLean, goal, goalLean, scrubbing, label, note }: Props) {
  const clip = useId();
  const m2 = (heightCm / 100) ** 2;
  const ms = scrubbing ? 0 : 1100;
  const { value, replay: replayKg } = useTween(kg ?? 22 * m2, ms);
  const { value: leanNow, replay: replayLean } = useTween(lean, ms);
  const replay = (fromKg: number) => {
    replayKg(fromKg);
    replayLean(startLean);
  };
  const canReplay = start !== null && kg !== null && Math.abs(start - kg) >= 0.05;

  // Opening the screen plays the way from the first weight to the current one.
  useEffect(() => {
    if (canReplay && !scrubbing) replay(start);
  }, [start === null]);

  const body = useMemo(() => drawBody({ sex, fat: (value - leanNow) / m2, lean: leanNow / m2 }), [sex, value, leanNow, m2]);
  const goalPath = useMemo(
    () => (goal === undefined ? null : drawBody({ sex, fat: (goal - goalLean) / m2, lean: goalLean / m2 }).outline),
    [sex, goal, goalLean, m2],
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
            <clipPath id={clip}><path d={body.outline} /></clipPath>
            <path d={body.outline} fill="#fff3e6" />
            {share !== null && share > 0 && (
              <g clipPath={`url(#${clip})`}>
                <path className="fl-body__wave" d={`M-140 ${level}q30 -9 60 0t60 0 60 0 60 0 60 0 60 0 60 0 60 0V${BODY_HEIGHT + 10}H-140z`} fill="#ffb224" />
              </g>
            )}
            <g clipPath={`url(#${clip})`}>
              {ROUNDING.map(([width, opacity]) => (
                <path key={width} d={body.outline} fill="none" stroke="#b9784a" strokeWidth={width} opacity={opacity} />
              ))}
              <path d={body.details} fill="#8f5a2c" opacity="0.4" />
              {body.definition > 0 && <path d={body.muscles} fill="#8f5a2c" opacity={0.55 * body.definition} />}
            </g>
            {goalPath && <path d={goalPath} fill="none" stroke="#0b5c3b" strokeWidth="2.2" strokeDasharray="1 6" strokeLinecap="round" />}
          </svg>
        </button>
      </div>
    </header>
  );
}
