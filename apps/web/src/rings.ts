export type RingArc = {
  /** Length of the coloured arc between the centres of its round ends. */
  length: number;
  /** Where the arc's first round end is centred, measured from 12 o'clock. */
  start: number;
  /** Past 100%: where the leading end of the second lap is, in degrees from 12 o'clock. */
  lapTip: number | null;
};

/**
 * One activity ring. The round ends are kept inside the arc: added outside of it, they would
 * close the gap and make 91% of a small ring look like 100%.
 */
export function ringArc(share: number, radius: number, stroke: number): RingArc | null {
  if (!Number.isFinite(share) || share <= 0) return null;
  const around = 2 * Math.PI * radius;
  const start = stroke / 2;
  // A full ring starts at 0, so no notch is left where its ends meet.
  if (share >= 1) {
    const lapTip = share > 1 ? (((share * around - start) / around) % 1) * 360 : null;
    return { length: around, start: 0, lapTip };
  }
  return { length: Math.max(0.01, share * around - stroke), start, lapTip: null };
}
