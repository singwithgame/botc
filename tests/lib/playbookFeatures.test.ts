import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// CI 테스트 환경에는 VITE_FIREBASE_* 환경변수가 없으므로 Firebase 초기화를 목 처리
vi.mock('../../src/lib/firebase', () => ({
  auth: {},
  database: {},
}));

import { createDummyMathProblem, isDummyMathAnswerCorrect } from '../../src/lib/nightDummy';
import {
  ROOM_CLEANUP_INTERVAL_MS,
  ROOM_CLEANUP_STORAGE_KEY,
  ROOM_TTL_MS,
  filterExpiredRoomIds,
  shouldRunRoomCleanup,
} from '../../src/lib/roomCleanup';

describe('B1: 비능력자 밤 위장용 두 자리 덧셈 유틸리티', () => {
  it('항상 10~99 범위의 두 자리 자연수 문제를 생성한다', () => {
    expect(createDummyMathProblem(() => 0)).toEqual({ x: 10, y: 10 });
    expect(createDummyMathProblem(() => 0.9999)).toEqual({ x: 99, y: 99 });

    for (let i = 0; i < 30; i++) {
      const { x, y } = createDummyMathProblem();
      expect(x).toBeGreaterThanOrEqual(10);
      expect(x).toBeLessThanOrEqual(99);
      expect(y).toBeGreaterThanOrEqual(10);
      expect(y).toBeLessThanOrEqual(99);
    }
  });

  it('정확한 정수 정답만 통과시키고 공백·문자·오답을 차단한다', () => {
    const problem = { x: 27, y: 58 };
    expect(isDummyMathAnswerCorrect(problem, '85')).toBe(true);
    expect(isDummyMathAnswerCorrect(problem, ' 85 ')).toBe(true);
    expect(isDummyMathAnswerCorrect(problem, '')).toBe(false);
    expect(isDummyMathAnswerCorrect(problem, '84')).toBe(false);
    expect(isDummyMathAnswerCorrect(problem, '85.0')).toBe(false);
    expect(isDummyMathAnswerCorrect(problem, 'abc')).toBe(false);
  });
});

describe('B3: 7일 경과 게임 방 자동 청소(TTL) 및 12시간 스로틀', () => {
  it('localStorage 12시간 스로틀 기준에 따라 실행 여부를 판단한다', () => {
    const now = 1_750_000_000_000;
    const makeStorage = (value: string | null) => ({
      getItem: vi.fn((key: string) => (key === ROOM_CLEANUP_STORAGE_KEY ? value : null)),
    });

    // 기록이 없으면 실행
    expect(shouldRunRoomCleanup(now, makeStorage(null))).toBe(true);
    // 12시간 이내면 스킵
    expect(
      shouldRunRoomCleanup(now, makeStorage(String(now - ROOM_CLEANUP_INTERVAL_MS + 1000)))
    ).toBe(false);
    // 12시간 경과 시 실행
    expect(
      shouldRunRoomCleanup(now, makeStorage(String(now - ROOM_CLEANUP_INTERVAL_MS)))
    ).toBe(true);
    // 깨진 값이면 안전하게 실행
    expect(shouldRunRoomCleanup(now, makeStorage('invalid-number'))).toBe(true);
  });

  it('createdAt이 7일(604800000ms) 초과 경과한 방만 만료 대상으로 선별한다', () => {
    const now = 1_750_000_000_000;
    const rooms = {
      '100001': { createdAt: now - ROOM_TTL_MS - 1 }, // 만료 대상
      '100002': { createdAt: now - ROOM_TTL_MS }, // 경계값(7일 이하) 보호
      '100003': { createdAt: now - 60_000 }, // 활성 방 보호
      '100004': {}, // createdAt 누락 기존 방 보호
      '100005': { createdAt: 'not-a-number' }, // 비정상 값 보호
      '100006': null,
    };

    expect(filterExpiredRoomIds(rooms, now)).toEqual(['100001']);
    expect(filterExpiredRoomIds(null, now)).toEqual([]);
  });

  it('database.rules.json에 createdAt 인덱스와 7일 TTL 삭제 보호 규칙이 정확히 반영되어 있다', () => {
    const rulesPath = resolve(process.cwd(), 'database.rules.json');
    const rules = JSON.parse(readFileSync(rulesPath, 'utf-8'));

    const publicRooms = rules.rules.public.rooms;
    expect(publicRooms['.indexOn']).toContain('createdAt');
    expect(publicRooms['.read']).toBe('auth != null');
    expect(publicRooms.$roomId['.write']).toContain("data.child('stUid').val() === auth.uid");
    expect(publicRooms.$roomId['.write']).toContain('!newData.exists()');
    expect(publicRooms.$roomId['.write']).toContain('604800000');
    expect(publicRooms.$roomId.createdAt['.validate']).toBe('newData.isNumber()');

    const secretRooms = rules.rules.secret.rooms;
    expect(secretRooms.$roomId['.read']).toContain("character').val() === 'spy'");
    expect(secretRooms.$roomId['.write']).toContain("data.child('stUid').val() === auth.uid");
    expect(secretRooms.$roomId['.write']).toContain('!newData.exists()');
    expect(secretRooms.$roomId['.write']).toContain('604800000');
  });
});
