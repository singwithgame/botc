import type { GamePhase, PublicLogEntry } from '../types/game';

const MAX_PUBLIC_LOGS = 60;

/**
 * 공용 보드에 표시할 공개 진행 로그에 새 항목을 추가합니다.
 * 비밀번호, 역할, 중독/취객 여부 등 비공개 정보는 절대 넣지 않아야 합니다.
 */
export function appendPublicLog(
  existing: PublicLogEntry[] | Record<string, PublicLogEntry> | undefined | null,
  entry: {
    dayNumber: number;
    phase: GamePhase;
    type: PublicLogEntry['type'];
    message: string;
  }
): PublicLogEntry[] {
  const normalized: PublicLogEntry[] = Array.isArray(existing)
    ? [...existing]
    : existing && typeof existing === 'object'
      ? Object.values(existing)
      : [];

  const now = Date.now();
  const nextEntry: PublicLogEntry = {
    id: `${now}_${Math.random().toString(36).slice(2, 7)}`,
    dayNumber: entry.dayNumber,
    phase: entry.phase,
    type: entry.type,
    message: entry.message,
    timestamp: now,
  };

  return [...normalized, nextEntry].slice(-MAX_PUBLIC_LOGS);
}
