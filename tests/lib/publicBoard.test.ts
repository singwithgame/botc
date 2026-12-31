import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  parseBoardRoomIdFromHash,
  parsePlayRoomIdFromHash,
  getPlayRoomHash,
  getPlayerInviteUrl,
  syncPlayRoomHash,
} from '../../src/lib/boardUrl';
import { appendPublicLog } from '../../src/lib/publicLog';

describe('공용 보드 URL 해시 파싱', () => {
  it('#/board/방코드 형식에서 방 코드를 정상 추출한다', () => {
    expect(parseBoardRoomIdFromHash('#/board/123456')).toBe('123456');
    expect(parseBoardRoomIdFromHash('#/board/123456/')).toBe('123456');
    expect(parseBoardRoomIdFromHash('#/board/ROOM_01')).toBe('ROOM_01');
  });

  it('유효하지 않은 해시는 null을 반환한다', () => {
    expect(parseBoardRoomIdFromHash('')).toBeNull();
    expect(parseBoardRoomIdFromHash('#/')).toBeNull();
    expect(parseBoardRoomIdFromHash('#/board/')).toBeNull();
    expect(parseBoardRoomIdFromHash('#/board/123456/extra')).toBeNull();
    expect(parseBoardRoomIdFromHash('#/room/123456')).toBeNull();
    expect(parseBoardRoomIdFromHash('#/play/123456')).toBeNull();
  });
});

describe('플레이어 초대 URL(#/play/방코드) 유틸리티', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('#/play/방코드 형식에서 방 코드를 정상 추출한다', () => {
    expect(parsePlayRoomIdFromHash('#/play/123456')).toBe('123456');
    expect(parsePlayRoomIdFromHash('#/play/123456/')).toBe('123456');
    expect(parsePlayRoomIdFromHash('#/play/ROOM_01')).toBe('ROOM_01');
  });

  it('유효하지 않은 플레이어 해시는 null을 반환한다', () => {
    expect(parsePlayRoomIdFromHash('')).toBeNull();
    expect(parsePlayRoomIdFromHash('#/')).toBeNull();
    expect(parsePlayRoomIdFromHash('#/play/')).toBeNull();
    expect(parsePlayRoomIdFromHash('#/play/123456/extra')).toBeNull();
    expect(parsePlayRoomIdFromHash('#/board/123456')).toBeNull();
  });

  it('플레이어 초대 해시와 전체 URL을 정확히 생성한다', () => {
    expect(getPlayRoomHash(' 123456 ')).toBe('#/play/123456');
    expect(getPlayRoomHash('   ')).toBe('');
    expect(getPlayerInviteUrl('123456', 'https://example.com/botc/')).toBe(
      'https://example.com/botc/#/play/123456'
    );
  });

  it('syncPlayRoomHash가 브라우저 해시를 #/play/방코드로 동기화하고 초기화 시 비운다', () => {
    const replaceState = vi.fn();
    const mockWindow = {
      location: {
        pathname: '/botc/',
        search: '',
        hash: '',
      },
      history: { replaceState },
    };
    vi.stubGlobal('window', mockWindow);

    expect(syncPlayRoomHash('123456')).toBe('#/play/123456');
    expect(replaceState).toHaveBeenCalledWith(null, '', '/botc/#/play/123456');

    mockWindow.location.hash = '#/play/123456';
    replaceState.mockClear();

    // 이미 동일한 해시면 불필요한 replaceState 호출 생략
    expect(syncPlayRoomHash('123456')).toBe('#/play/123456');
    expect(replaceState).not.toHaveBeenCalled();

    // 세션 초기화 시 해시 제거
    expect(syncPlayRoomHash(null)).toBe('');
    expect(replaceState).toHaveBeenCalledWith(null, '', '/botc/');
  });
});

describe('공용 진행 로그 유틸리티', () => {
  it('새 공개 로그 항목을 안전하게 누적하고 최대 개수를 유지한다', () => {
    let logs = appendPublicLog(undefined, {
      dayNumber: 1,
      phase: 'night',
      type: 'phase',
      message: '게임이 시작되었습니다.',
    });
    expect(logs).toHaveLength(1);
    expect(logs[0].message).toBe('게임이 시작되었습니다.');

    for (let i = 0; i < 70; i++) {
      logs = appendPublicLog(logs, {
        dayNumber: 1,
        phase: 'day',
        type: 'vote',
        message: `로그 ${i}`,
      });
    }
    expect(logs).toHaveLength(60);
    expect(logs[logs.length - 1].message).toBe('로그 69');
  });

  it('Firebase 객체 형태로 내려온 기존 로그도 배열로 정규화한다', () => {
    const asObj = {
      0: {
        id: 'init',
        dayNumber: 1,
        phase: 'night' as const,
        type: 'phase' as const,
        message: '시작',
        timestamp: 1000,
      },
    };
    const next = appendPublicLog(asObj, {
      dayNumber: 1,
      phase: 'day',
      type: 'death',
      message: '아침 사망자 없음',
    });
    expect(next).toHaveLength(2);
    expect(next[0].id).toBe('init');
    expect(next[1].message).toBe('아침 사망자 없음');
  });
});
