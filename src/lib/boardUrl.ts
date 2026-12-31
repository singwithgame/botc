/**
 * 공용 보드(#/board/방코드) 및 플레이어 원클릭 초대(#/play/방코드) URL 생성·파싱 유틸리티입니다.
 * GitHub Pages 등 정적 호스팅 환경에서도 404 없이 동작하도록 Hash 라우팅을 사용합니다.
 */

const BOARD_HASH_REGEX = /^#\/board\/([A-Za-z0-9_-]+)\/?$/;
const PLAY_HASH_REGEX = /^#\/play\/([A-Za-z0-9_-]+)\/?$/;

/**
 * 현재 URL 해시에서 공용 보드 방 코드를 추출합니다.
 * 일치하지 않으면 null을 반환합니다.
 */
export function parseBoardRoomIdFromHash(hash: string): string | null {
  if (!hash) return null;
  const match = hash.trim().match(BOARD_HASH_REGEX);
  if (!match) return null;
  return decodeURIComponent(match[1]);
}

/**
 * 현재 URL 해시에서 플레이어 입장 방 코드(#/play/방코드)를 추출합니다.
 * 일치하지 않으면 null을 반환합니다.
 */
export function parsePlayRoomIdFromHash(hash: string): string | null {
  if (!hash) return null;
  const match = hash.trim().match(PLAY_HASH_REGEX);
  if (!match) return null;
  return decodeURIComponent(match[1]);
}

/**
 * 특정 방 코드에 대한 플레이어 입장 해시(#/play/방코드)를 생성합니다.
 */
export function getPlayRoomHash(roomId: string): string {
  const cleanId = roomId.trim();
  if (!cleanId) return '';
  return `#/play/${encodeURIComponent(cleanId)}`;
}

/**
 * 특정 방 코드에 대한 플레이어 원클릭 초대 전체 URL을 생성합니다.
 */
export function getPlayerInviteUrl(roomId: string, baseUrl?: string): string {
  const resolvedBaseUrl = baseUrl ?? `${window.location.origin}${window.location.pathname}`;
  return `${resolvedBaseUrl}${getPlayRoomHash(roomId)}`;
}

/**
 * 브라우저 주소의 해시를 #/play/방코드로 동기화하거나(입장 시) 비웁니다(퇴장·초기화 시).
 * 히스토리 스택이 불필요하게 쌓이지 않도록 replaceState를 사용합니다.
 */
export function syncPlayRoomHash(roomId: string | null): string {
  const targetHash = roomId ? getPlayRoomHash(roomId) : '';
  const baseUrl = `${window.location.pathname}${window.location.search}`;
  if (window.location.hash !== targetHash) {
    window.history.replaceState(null, '', `${baseUrl}${targetHash}`);
  }
  return targetHash;
}

/**
 * 특정 방 코드에 대한 공용 보드 전체 URL을 생성합니다.
 */
export function getPublicBoardUrl(roomId: string): string {
  const cleanId = encodeURIComponent(roomId.trim());
  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  return `${baseUrl}#/board/${cleanId}`;
}

/**
 * 공용 보드 화면을 새 창(또는 새 탭)으로 엽니다.
 * 기존 탭의 세션과 독립적으로 안전하게 열리도록 noopener, noreferrer를 적용합니다.
 */
export function openPublicBoardWindow(roomId: string): void {
  const url = getPublicBoardUrl(roomId);
  window.open(url, '_blank', 'noopener,noreferrer');
}
