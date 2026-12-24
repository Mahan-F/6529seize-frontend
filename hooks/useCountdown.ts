"use client";

import { useEffect, useState } from "react";
import { useDisplayTimeZone } from "@/hooks/useDisplayTimeZone";
import {
  formatCountdown,
  type ShortCountdownFormatter,
} from "@/utils/timeFormatters";

/**
 * Hook that provides auto-updating countdown text
 * @param targetTime Future timestamp in milliseconds or null
 * @param formatShort Optional full message for countdowns shorter than a day
 * @returns The countdown text and the time it was made for. Give `now` to any
 * other value that depends on the clock: React Compiler caches a call that
 * reads the clock itself, so that value would never change.
 */
export function useCountdown(
  targetTime: number | null,
  formatShort?: ShortCountdownFormatter
): { text: string; now: number } {
  const [now, setNow] = useState(() => Date.now());
  const zone = useDisplayTimeZone();

  useEffect(() => {
    if (targetTime === null) {
      return;
    }

    // Determine update frequency based on time remaining
    function getUpdateInterval(timeRemaining: number): number {
      if (timeRemaining < 60 * 60 * 1000) {
        return 60 * 1000; // 1 minute updates when < 1 hour away
      }

      if (timeRemaining < 24 * 60 * 60 * 1000) {
        return 5 * 60 * 1000; // 5 minute updates when < 1 day away
      }
      return 60 * 60 * 1000; // 1 hour updates otherwise
    }

    // Choose each delay from the time left, and stop once the target is reached
    let timeout: ReturnType<typeof setTimeout>;
    const update = () => {
      const current = Date.now();
      setNow(current);
      const timeRemaining = targetTime - current;
      if (timeRemaining > 0) {
        timeout = setTimeout(
          update,
          Math.min(getUpdateInterval(timeRemaining), timeRemaining)
        );
      }
    };
    timeout = setTimeout(update, 0);

    // Clean up timeout on unmount or when targetTime changes
    return () => clearTimeout(timeout);
  }, [targetTime]);

  // ✅ Calculate display during rendering (not in effect)
  return { text: formatCountdown(targetTime, zone, formatShort, now), now };
}
