// stand-in: https://github.com/metacensus/library-ui/issues/609
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export type HeadlineProps = {
  /** What is estimated: "Odds ratio". */
  measure: string;
  /** Each as written: "1.80". */
  estimate: string;
  lower: string;
  upper: string;
  /** Names the estimate whose count-up has run, so it counts once however often it is shown. */
  countKey: string;
  /** The estimate's size in px; 64 by default. */
  size?: 64 | 32;
};

const COUNT_MS = 900;
const counted = new Set<string>();

const reduced = () => typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const places = (written: string) => written.split(".")[1]?.length ?? 0;

/** `written` at `progress` (0 to 1) of its count-up from 0, to its own places. */
export const countedTo = (written: string, progress: number) => {
  const n = Number(written);
  return Number.isFinite(n) ? (n * progress).toFixed(places(written)) : written;
};

/** Counts the headline's figures up from 0 once per `key`, and holds them still under reduced motion. */
function useCount(key: string) {
  const [progress, setProgress] = useState(() => (counted.has(key) || reduced() ? 1 : 0));
  useEffect(() => {
    if (progress === 1) return;
    counted.add(key);
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - start) / COUNT_MS);
      setProgress(1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [key]);
  return progress;
}

/** An estimate and its 95% interval at 64px or 32px in tabular figures, counting up once on first show. */
export function Headline({ measure, estimate, lower, upper, countKey, size = 64 }: HeadlineProps) {
  const progress = useCount(countKey);
  const whole = `${measure} ${estimate}, 95% CI ${lower} to ${upper}`;
  return (
    <span className="flex flex-col gap-1" aria-label={whole} role="group">
      <span className="text-sm font-medium text-(--mc-ink-secondary)" aria-hidden="true">
        {measure}
      </span>
      <span className="flex items-baseline gap-4 tabular-nums" aria-hidden="true">
        <span className={cn(size === 64 ? "text-[64px]" : "text-[32px]", "leading-none font-semibold")}>{countedTo(estimate, progress)}</span>
        <span className={size === 64 ? "text-2xl" : "text-base"}>
          95% CI {countedTo(lower, progress)} to {countedTo(upper, progress)}
        </span>
      </span>
    </span>
  );
}
