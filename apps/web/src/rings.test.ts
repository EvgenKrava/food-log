import { describe, expect, it } from 'vitest';
import { ringArc } from './rings';

const R = 24;
const W = 13;
const around = 2 * Math.PI * R;

describe('ringArc', () => {
  it('draws nothing when nothing is eaten', () => {
    expect(ringArc(0, R, W)).toBeNull();
    expect(ringArc(Number.NaN, R, W)).toBeNull();
  });

  it('covers exactly the share, round ends included', () => {
    const arc = ringArc(0.91, R, W);
    expect(arc?.lapTip).toBeNull();
    expect(((arc?.length ?? 0) + W) / around).toBeCloseTo(0.91);
  });

  it('shows a dot for a tiny share', () => {
    expect(ringArc(0.001, R, W)?.length).toBeGreaterThan(0);
  });

  it('closes at 100% and starts a second lap after it', () => {
    expect(ringArc(1, R, W)).toEqual({ length: around, start: 0, lapTip: null });
    const over = ringArc(1.25, R, W);
    expect(over?.length).toBeCloseTo(around);
    expect(over?.lapTip).toBeCloseTo(((1.25 * around - W / 2) / around - 1) * 360);
  });
});
