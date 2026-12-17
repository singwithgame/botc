import { useEffect, useState } from 'react';

/**
 * 지정된 이벤트 타임스탬프로부터 `durationMs` 동안만 true를 반환하고,
 * 만료 시 자동으로 false로 전환해 오버레이가 제때 닫히도록 보장하는 훅입니다.
 */
export function useTimedEventVisibility(
  eventKey: string | null,
  timestamp: number | null,
  durationMs: number = 60000
): boolean {
  const [expiredKey, setExpiredKey] = useState<string | null>(null);

  useEffect(() => {
    if (!eventKey || !timestamp) return;

    const remaining = durationMs - (Date.now() - timestamp);
    if (remaining <= 0) {
      const immediateTimer = window.setTimeout(() => setExpiredKey(eventKey), 0);
      return () => window.clearTimeout(immediateTimer);
    }

    const timer = window.setTimeout(() => {
      setExpiredKey(eventKey);
    }, remaining);

    return () => window.clearTimeout(timer);
  }, [eventKey, timestamp, durationMs]);

  if (!eventKey || !timestamp) return false;
  return expiredKey !== eventKey;
}
