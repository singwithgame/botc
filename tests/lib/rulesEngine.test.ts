import { describe, it, expect } from 'vitest';
import { resolveNightActions, getNightSuggestions } from '../../src/lib/rulesEngine';
import { handleDemonDeath } from '../../src/lib/gameLogic';
import type { SecretRoomState, PublicRoomState } from '../../src/types/game';

describe('Rules Engine: Trouble Brewing', () => {
  it('should process poisoner -> monk -> demon -> info roles correctly', () => {
    const publicState: PublicRoomState = {
      status: 'night',
      dayNumber: 2,
      players: {
        'p1': { uid: 'p1', name: 'Alice', isDead: false, hasGhostVote: false, seatIndex: 0 }, // Poisoner
        'p2': { uid: 'p2', name: 'Bob', isDead: false, hasGhostVote: false, seatIndex: 1 },   // Monk
        'p3': { uid: 'p3', name: 'Charlie', isDead: false, hasGhostVote: false, seatIndex: 2 }, // Imp
        'p4': { uid: 'p4', name: 'Dave', isDead: false, hasGhostVote: false, seatIndex: 3 },  // Fortune Teller
        'p5': { uid: 'p5', name: 'Eve', isDead: false, hasGhostVote: false, seatIndex: 4 },   // Washerwoman
      },
      nominations: null,
    };

    const secretState: SecretRoomState = {
      stUid: 'st1',
      players: {
        'p1': { character: 'poisoner', alignment: 'evil', isDrunk: false, isPoisoned: false, bluffs: [] },
        'p2': { character: 'monk', alignment: 'good', isDrunk: false, isPoisoned: false, bluffs: [] },
        'p3': { character: 'imp', alignment: 'evil', isDrunk: false, isPoisoned: false, bluffs: ['soldier', 'mayor', 'saint'] },
        'p4': { character: 'fortune_teller', alignment: 'good', isDrunk: false, isPoisoned: false, bluffs: [] },
        'p5': { character: 'washerwoman', alignment: 'good', isDrunk: false, isPoisoned: false, bluffs: [] },
      },
      nightActions: {
        'p1': { targetUid: 'p4', target2Uid: null, status: 'completed' }, // Poisoner targets Fortune Teller
        'p2': { targetUid: 'p5', target2Uid: null, status: 'completed' }, // Monk protects Washerwoman
        'p3': { targetUid: 'p5', target2Uid: null, status: 'completed' }, // Imp attacks Washerwoman
        'p4': { targetUid: 'p3', target2Uid: 'p5', status: 'completed' }, // Fortune Teller checks Imp and Washerwoman
      },
      nightResults: {},
    };

    const { newPublicState, newSecretState } = resolveNightActions(publicState, secretState);

    // 1. Poisoner poisons p4 (Fortune Teller)
    expect(newSecretState.players['p4'].isPoisoned).toBe(true);

    // 2. Monk protects p5 (Washerwoman), Imp attacks p5 -> p5 should NOT be dead
    expect(newPublicState.players['p5'].isDead).toBe(false);

    // 3. Fortune Teller is poisoned, so they should get false info (or arbitrary, we'll simulate 'No' instead of 'Yes')
    // In our simplified engine, we might just return an 'error' or 'arbitrary' message for poisoned/drunk.
    expect(newSecretState.nightResults['p4'].message).toBeDefined();
    // In actual game, ST decides if poisoned FT gets a Yes or No. For our MVP automated engine, 
    // maybe we just flag it so ST can choose, or we auto-generate the wrong answer.
    // Let's assume the engine auto-generates the OPPOSITE answer if poisoned.
    // Imp is demon, Washerwoman is not. Real answer: Yes. Poisoned answer: No.
    expect(newSecretState.nightResults['p4'].message).toContain('No'); 
  });

  it('중독된 군인은 임프 공격에 사망해야 하며, 공감자는 사망 반영 후 생존 이웃을 판정해야 한다', () => {
    const publicState: PublicRoomState = {
      status: 'night',
      dayNumber: 2,
      players: {
        p1: { uid: 'p1', name: 'A', isDead: false, hasGhostVote: false, seatIndex: 0 }, // Empath
        p2: { uid: 'p2', name: 'B', isDead: false, hasGhostVote: false, seatIndex: 1 }, // Soldier (will be poisoned & killed)
        p3: { uid: 'p3', name: 'C', isDead: false, hasGhostVote: false, seatIndex: 2 }, // Imp
        p4: { uid: 'p4', name: 'D', isDead: false, hasGhostVote: false, seatIndex: 3 }, // Poisoner
        p5: { uid: 'p5', name: 'E', isDead: false, hasGhostVote: false, seatIndex: 4 }, // Chef (good)
      },
      nominations: null,
    };

    const secretState: SecretRoomState = {
      stUid: 'st1',
      players: {
        p1: { character: 'empath', alignment: 'good', isDrunk: false, isPoisoned: false, bluffs: [] },
        p2: { character: 'soldier', alignment: 'good', isDrunk: false, isPoisoned: false, bluffs: [] },
        p3: { character: 'imp', alignment: 'evil', isDrunk: false, isPoisoned: false, bluffs: [] },
        p4: { character: 'poisoner', alignment: 'evil', isDrunk: false, isPoisoned: false, bluffs: [] },
        p5: { character: 'chef', alignment: 'good', isDrunk: false, isPoisoned: false, bluffs: [] },
      },
      nightActions: {
        p4: { targetUid: 'p2', target2Uid: null, status: 'completed' }, // Poison Soldier
        p3: { targetUid: 'p2', target2Uid: null, status: 'completed' }, // Imp kills poisoned Soldier
      },
      nightResults: {},
    };

    const { newPublicState, newSecretState } = resolveNightActions(publicState, secretState);
    // 중독된 군인은 사망해야 함
    expect(newPublicState.players['p2'].isDead).toBe(true);
    // p2가 사망했으므로 p1(공감자)의 양옆 생존 이웃은 p5(선)와 p3(임프, 악) -> 악마 기운 1
    expect(newSecretState.nightResults['p1'].message).toContain('1');
  });

  it('세탁부는 외부인을 마을 주민으로 오추천하지 않는다', () => {
    const publicState: PublicRoomState = {
      status: 'night',
      dayNumber: 1,
      players: {
        p1: { uid: 'p1', name: 'Washer', isDead: false, hasGhostVote: false, seatIndex: 0 },
        p2: { uid: 'p2', name: 'Saint', isDead: false, hasGhostVote: false, seatIndex: 1 },
        p3: { uid: 'p3', name: 'Chef', isDead: false, hasGhostVote: false, seatIndex: 2 },
        p4: { uid: 'p4', name: 'Imp', isDead: false, hasGhostVote: false, seatIndex: 3 },
        p5: { uid: 'p5', name: 'Baron', isDead: false, hasGhostVote: false, seatIndex: 4 },
      },
      nominations: null,
    };

    const secretState: SecretRoomState = {
      stUid: 'st1',
      players: {
        p1: { character: 'washerwoman', alignment: 'good', isDrunk: false, isPoisoned: false, bluffs: [] },
        p2: { character: 'saint', alignment: 'good', isDrunk: false, isPoisoned: false, bluffs: [] },
        p3: { character: 'chef', alignment: 'good', isDrunk: false, isPoisoned: false, bluffs: [] },
        p4: { character: 'imp', alignment: 'evil', isDrunk: false, isPoisoned: false, bluffs: [] },
        p5: { character: 'baron', alignment: 'evil', isDrunk: false, isPoisoned: false, bluffs: [] },
      },
      nightActions: {},
      nightResults: {},
    };

    const suggestions = getNightSuggestions(publicState, secretState);
    expect(suggestions['p1'].message).toContain('요리사');
    expect(suggestions['p1'].message).not.toContain('성자');
  });

  it('중독된 핏빛 후계자는 악마 일반 사망 시 계승할 수 없다', () => {
    const pub: PublicRoomState = {
      status: 'day',
      dayNumber: 1,
      players: {
        p1: { uid: 'p1', name: 'Imp', isDead: true, hasGhostVote: true, seatIndex: 0 },
        p2: { uid: 'p2', name: 'SW', isDead: false, hasGhostVote: false, seatIndex: 1 },
        p3: { uid: 'p3', name: 'G1', isDead: false, hasGhostVote: false, seatIndex: 2 },
        p4: { uid: 'p4', name: 'G2', isDead: false, hasGhostVote: false, seatIndex: 3 },
        p5: { uid: 'p5', name: 'G3', isDead: false, hasGhostVote: false, seatIndex: 4 },
      },
      nominations: null,
    };
    const sec: SecretRoomState = {
      stUid: 'st1',
      players: {
        p1: { character: 'imp', alignment: 'evil', isDrunk: false, isPoisoned: false, bluffs: [] },
        p2: { character: 'scarlet_woman', alignment: 'evil', isDrunk: false, isPoisoned: true, bluffs: [] },
        p3: { character: 'chef', alignment: 'good', isDrunk: false, isPoisoned: false, bluffs: [] },
        p4: { character: 'empath', alignment: 'good', isDrunk: false, isPoisoned: false, bluffs: [] },
        p5: { character: 'mayor', alignment: 'good', isDrunk: false, isPoisoned: false, bluffs: [] },
      },
      nightActions: {},
      nightResults: {},
    };

    expect(handleDemonDeath(pub, sec, false, 'p1')).toBe(false);
    expect(sec.players['p2'].character).toBe('scarlet_woman');
  });
});
