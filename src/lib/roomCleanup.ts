import { endAt, get, orderByChild, query, ref, remove } from 'firebase/database';
import { database } from './firebase';

// 7일(604,800,000ms) 이상 경과한 오래된 게임 방을 무료 티어에서 자동 정리하기 위한 상수
export const ROOM_CLEANUP_STORAGE_KEY = 'botc_last_room_cleanup';
export const ROOM_CLEANUP_INTERVAL_MS = 12 * 60 * 60 * 1000;
export const ROOM_TTL_MS = 7 * 24 * 60 * 60 * 1000;

type StorageReader = Pick<Storage, 'getItem'>;
type StorageAdapter = Pick<Storage, 'getItem' | 'setItem'>;

let inFlightCleanup: Promise<number> | null = null;

function getBrowserStorage(): StorageAdapter | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // 프라이빗 브라우징 등 localStorage 접근이 차단된 환경 방어
  }
  return null;
}

/**
 * 브라우저당 12시간 스로틀 기준을 충족해 만료 방 정리를 실행해야 하는지 확인합니다.
 */
export function shouldRunRoomCleanup(
  now: number = Date.now(),
  storage: StorageReader | null = getBrowserStorage()
): boolean {
  if (!storage) return true;
  try {
    const raw = storage.getItem(ROOM_CLEANUP_STORAGE_KEY);
    if (!raw) return true;
    const lastCleanup = Number(raw);
    if (!Number.isFinite(lastCleanup)) return true;
    return now - lastCleanup >= ROOM_CLEANUP_INTERVAL_MS;
  } catch {
    return true;
  }
}

/**
 * 조회된 공개 방 목록에서 7일(TTL)이 지난 방 ID만 안전하게 선별합니다.
 * createdAt이 없거나 숫자가 아닌 기존 방은 보호를 위해 제외합니다.
 */
export function filterExpiredRoomIds(
  rooms: Record<string, { createdAt?: unknown } | null> | null | undefined,
  now: number = Date.now()
): string[] {
  if (!rooms || typeof rooms !== 'object') return [];

  return Object.keys(rooms).filter((roomId) => {
    const createdAt = rooms[roomId]?.createdAt;
    return typeof createdAt === 'number' && Number.isFinite(createdAt) && now - createdAt > ROOM_TTL_MS;
  });
}

/**
 * 로비 진입 시 12시간에 최대 1회, 생성 후 7일이 경과한 게임 방(public/secret)을 정리합니다.
 */
export async function cleanupExpiredRooms(options?: {
  now?: number;
  force?: boolean;
}): Promise<number> {
  if (inFlightCleanup) return inFlightCleanup;

  const now = options?.now ?? Date.now();
  const storage = getBrowserStorage();

  if (!options?.force && !shouldRunRoomCleanup(now, storage)) {
    return 0;
  }

  // 다른 탭이나 리렌더에서 중복 쿼리가 나가지 않도록 스로틀 타임스탬프를 먼저 기록
  if (storage) {
    try {
      storage.setItem(ROOM_CLEANUP_STORAGE_KEY, String(now));
    } catch {
      // 스토리지 쓰기 실패 시에도 정리 작업은 계속 진행
    }
  }

  const run = async (): Promise<number> => {
    try {
      const expiredQuery = query(
        ref(database, 'public/rooms'),
        orderByChild('createdAt'),
        endAt(now - ROOM_TTL_MS)
      );
      const snapshot = await get(expiredQuery);
      if (!snapshot.exists()) return 0;

      const expiredRoomIds = filterExpiredRoomIds(
        snapshot.val() as Record<string, { createdAt?: unknown } | null>,
        now
      );
      if (expiredRoomIds.length === 0) return 0;

      // 공개 방을 먼저 삭제한 뒤(보안 규칙에서 7일 TTL 검증) 연결된 비밀 방 노드를 정리
      const results = await Promise.allSettled(
        expiredRoomIds.map(async (roomId) => {
          await remove(ref(database, `public/rooms/${roomId}`));
          await remove(ref(database, `secret/rooms/${roomId}`)).catch(() => {
            // 비밀 방이 이미 삭제되었거나 존재하지 않는 경우 무시
          });
        })
      );

      return results.filter((res) => res.status === 'fulfilled').length;
    } catch (error) {
      console.error('Failed to cleanup expired rooms:', error);
      return 0;
    } finally {
      inFlightCleanup = null;
    }
  };

  inFlightCleanup = run();
  return inFlightCleanup;
}
