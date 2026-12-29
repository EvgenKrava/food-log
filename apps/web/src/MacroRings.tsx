import { ringArc } from './rings';

const STROKE = 13;
const RADII = [53, 38.5, 24];

export type Ring = { key: string; color: string; share: number };

/** Activity rings, the first one outside. Decorative: the numbers stand next to it as text. */
export function MacroRings({ rings }: { rings: readonly Ring[] }) {
  return (
    <svg className="fl-rings" viewBox="0 0 120 120" aria-hidden="true">
      {rings.slice(0, RADII.length).map((ring, i) => (
        <RingShape key={ring.key} ring={ring} r={RADII[i] ?? 0} />
      ))}
    </svg>
  );
}

/** Apple's Move colour, so the ring reads the same as in the Fitness app. */
export const BURN_COLOR = '#f0144f';

/** The single ring of burned calories against the day's goal. */
export function BurnRing({ share, className }: { share: number; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 120 120" aria-hidden="true">
      <RingShape ring={{ key: 'burned', color: BURN_COLOR, share }} r={49} stroke={20} />
    </svg>
  );
}

function RingShape({ ring, r, stroke = STROKE }: { ring: Ring; r: number; stroke?: number }) {
  const arc = ringArc(ring.share, r, stroke);
  const around = 2 * Math.PI * r;
  const circle = { cx: 60, cy: 60, r, fill: 'none', strokeWidth: stroke };
  return (
    <g style={{ ['--c' as string]: ring.color }} transform="rotate(-90 60 60)">
      <circle {...circle} className="fl-rings__track" />
      {arc && (
        <circle
          {...circle}
          className="fl-rings__arc"
          strokeLinecap="round"
          strokeDasharray={`${arc.length} ${around}`}
          strokeDashoffset={-arc.start}
        />
      )}
      {arc && arc.lapTip !== null && (
        <g transform={`rotate(${arc.lapTip} 60 60)`}>
          {/* The shadow lies just ahead of the tip; the tail behind the tip hides its other half. */}
          <circle className="fl-rings__shadow" cx={60 + r} cy={60 + 3} r={stroke / 2} />
          <circle
            {...circle}
            className="fl-rings__arc"
            strokeLinecap="round"
            strokeDasharray={`${around / 8} ${around}`}
            transform="rotate(-45 60 60)"
          />
        </g>
      )}
    </g>
  );
}
