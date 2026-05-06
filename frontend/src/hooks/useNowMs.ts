import { useEffect, useState } from "react";

// Returns the current epoch ms, updating on the given interval. Used for
// "freshness" badges (e.g. NEW asset markers) so we don't have to call
// Date.now() inline during render — which violates the react-hooks/purity rule.
export function useNowMs(intervalMs: number = 30_000): number {
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    const handle = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(handle);
  }, [intervalMs]);
  return now;
}
