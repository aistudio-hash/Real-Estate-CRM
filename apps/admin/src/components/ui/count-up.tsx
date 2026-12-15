import { useEffect, useRef } from 'react';
import { animate, useReducedMotion } from 'motion/react';
import { formatCount } from '@/lib/format';

/**
 * A number that counts up from zero when it first appears (and eases between later values).
 * Screen readers and reduced-motion users get the final value straight away.
 */
export function CountUp({ value, format = formatCount, duration = 0.9 }: { value: number; format?: (n: number) => string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(0);
  const still = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (still) { el.textContent = format(value); from.current = value; return; }
    const controls = animate(from.current, value, {
      duration, ease: [0.2, 0.8, 0.2, 1],
      onUpdate: (n) => { el.textContent = format(Math.round(n)); },
    });
    from.current = value;
    return () => controls.stop();
  }, [value, still, duration, format]);
  return (
    <>
      {/* Text is written by the effect only, so React never fights the animation over this node. */}
      <span ref={ref} aria-hidden />
      <span className="sr-only">{format(value)}</span>
    </>
  );
}
