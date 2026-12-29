import { useEffect, useRef, useState } from 'react';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Follows `target` smoothly. `replay(from)` jumps to a value and runs back to the target. */
export function useTween(target: number, ms: number): { value: number; replay: (from: number) => void } {
  const [value, setValue] = useState(target);
  const [run, setRun] = useState(0);
  const now = useRef(target);

  useEffect(() => {
    const from = now.current;
    const show = (v: number) => {
      now.current = v;
      setValue(v);
    };
    let frame = 0;
    const began = performance.now();
    const step = (time: number) => {
      const p = ms <= 0 || reduced() ? 1 : Math.min(1, Math.max(0, (time - began) / ms));
      show(from + (target - from) * (1 - (1 - p) ** 3));
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, ms, run]);

  return {
    value,
    replay: (from) => {
      now.current = from;
      setRun((n) => n + 1);
    },
  };
}
