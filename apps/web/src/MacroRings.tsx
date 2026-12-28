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

function RingShape({ ring, r }: { ring: Ring; r: number }) {
  const arc = ringArc(ring.share, r, STROKE);
  const around = 2 * Math.PI * r;
  const circle = { cx: 60, cy: 60, r, fill: 'none', strokeWidth: STROKE };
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
          <circle className="fl-rings__shadow" cx={60 + r} cy={60 + 3} r={STROKE / 2} />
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
