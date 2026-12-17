import type { GameHistory, PublicRoomState, SecretRoomState } from '../types/game';
import type { Alignment, RoleType } from '../types/character';

export interface WinningPlayerEntry {
  name: string;
  character: RoleType | null;
  originalCharacter?: RoleType | null;
  fakeCharacter?: RoleType | null;
  isRedHerring?: boolean;
  alignment: Alignment | null;
}

/**
 * 악마가 사망했을 때 핏빛 후계자(Scarlet Woman)가 계승할 수 있는지 체크하고 처리합니다.
 * @returns 계승 성공 여부
 */
export function handleDemonDeath(
  pub: PublicRoomState,
  sec: SecretRoomState,
  isStarpass: boolean = false,
  deadDemonUid: string
): boolean {
  // 룰북: '악마가 죽기 직전' 생존자가 5명 이상일 때 핏빛 후계자가 계승함
  // 이미 pub.players[targetUid].isDead = true 처리가 된 상태이므로 방금 죽은 악마를 포함해 계산합니다.
  const alivePlayersCount = Object.values(pub.players).filter((p) => !p.isDead).length + 1;

  if (isStarpass) {
    // 스타패스: 생존자 수와 상관없이 살아있는 하수인 중 한 명이 임프가 됨
    const aliveMinions = Object.entries(sec.players).filter(
      ([uid, p]) =>
        ['poisoner', 'spy', 'scarlet_woman', 'baron'].includes(p.character || '') &&
        !pub.players[uid]?.isDead
    );

    if (aliveMinions.length > 0) {
      // 핏빛 후계자가 살아있다면 우선 계승, 아니면 첫 번째 생존 하수인
      const sw = aliveMinions.find(([, p]) => p.character === 'scarlet_woman');
      const successorUid = sw ? sw[0] : aliveMinions[0][0];

      sec.players[successorUid].character = 'imp';
      sec.players[deadDemonUid].character = 'dead_imp';
      return true;
    }
  } else {
    // 일반 사망: 5인 이상이고 핏빛 후계자가 생존·정상(비중독/비취객) 상태일 때만 계승 가능
    if (alivePlayersCount >= 5) {
      const swEntry = Object.entries(sec.players).find(
        ([uid, p]) =>
          p.character === 'scarlet_woman' &&
          !pub.players[uid]?.isDead &&
          !p.isPoisoned &&
          !p.isDrunk
      );

      if (swEntry) {
        const swUid = swEntry[0];
        sec.players[swUid].character = 'imp';
        sec.players[deadDemonUid].character = 'dead_imp';
        return true;
      }
    }
  }

  return false;
}

/**
 * 현재 게임의 승리 조건을 판정합니다.
 */
export function checkWinCondition(
  pub: PublicRoomState,
  sec: SecretRoomState
): { winner: 'good' | 'evil'; reason: string } | null {
  const alivePlayers = Object.values(pub.players).filter((p) => !p.isDead);
  const imp = Object.entries(sec.players).find(
    ([uid, p]) => p.character === 'imp' && !pub.players[uid]?.isDead
  );

  // 1. 선의 승리: 악마가 죽고 계승자도 없을 때
  if (!imp) {
    return { winner: 'good', reason: '악마(임프) 사망' };
  }

  // 2. 악의 승리: 생존자가 2명만 남았을 때 (악마 포함)
  if (alivePlayers.length <= 2) {
    return { winner: 'evil', reason: '생존자 2인(악마 포함) 도달' };
  }

  return null;
}

/**
 * 게임 종료 시 승리자 명단과 영구 저장용 히스토리 레코드를 일관된 형식으로 생성합니다.
 */
export function buildEndGamePayload(
  pub: PublicRoomState,
  sec: SecretRoomState,
  roomId: string,
  winResult: { winner: 'good' | 'evil'; reason: string }
): {
  winningPlayers: WinningPlayerEntry[];
  historyId: string;
  historyRecord: GameHistory;
} {
  const playersList = Object.values(pub.players);

  const winningPlayers: WinningPlayerEntry[] = playersList
    .map((p) => {
      const secret = sec.players[p.uid];
      return {
        name: p.name,
        character: secret?.character || null,
        originalCharacter: secret?.originalCharacter || null,
        fakeCharacter: secret?.fakeCharacter || null,
        isRedHerring: secret?.isRedHerring || false,
        alignment: secret?.alignment || null,
      };
    })
    .filter((p) => p.alignment === winResult.winner);

  const timestamp = Date.now();
  const historyId = `${timestamp}_${roomId}`;
  const historyRecord: GameHistory = {
    id: historyId,
    timestamp,
    winner: winResult.winner,
    winReason: winResult.reason || '알 수 없는 이유',
    evilInfo: sec.evilInfo || null,
    players: playersList.map((p) => ({
      uid: p.uid,
      name: p.name,
      character: sec.players[p.uid]?.character || null,
      originalCharacter: sec.players[p.uid]?.originalCharacter || null,
      fakeCharacter: sec.players[p.uid]?.fakeCharacter || null,
      isRedHerring: sec.players[p.uid]?.isRedHerring || false,
      messageHistory: sec.players[p.uid]?.messageHistory || [],
    })),
    dayLogs: sec.dayLogs || {},
  };

  return { winningPlayers, historyId, historyRecord };
}
