import type { PublicRoomState, SecretPlayer, SecretRoomState } from '../types/game';
import { buildEndGamePayload, checkWinCondition, handleDemonDeath } from './gameLogic';
import { appendPublicLog } from './publicLog';

export function checkVirginTrigger(
  nominatorSecret: SecretPlayer | undefined,
  askSpyExecute: () => boolean
): boolean {
  if (
    nominatorSecret?.alignment === 'good' &&
    !['butler', 'drunk', 'recluse', 'saint'].includes(nominatorSecret.character || '')
  ) {
    return true;
  } else if (nominatorSecret?.character === 'spy') {
    if (askSpyExecute()) {
      return true;
    }
  }
  return false;
}

export function executeVirginPower(
  roomState: PublicRoomState,
  secretState: SecretRoomState,
  nominatorUid: string,
  targetUid: string,
  roomId: string,
  nominatorName: string
): Record<string, unknown> {
  const pubClone: PublicRoomState = structuredClone(roomState);
  const secClone: SecretRoomState = structuredClone(secretState);

  pubClone.players[nominatorUid].isDead = true;
  pubClone.players[nominatorUid].hasGhostVote = true;
  pubClone.lastExecutedUid = nominatorUid;
  secClone.players[targetUid].isUsed = true;

  if (secClone.players[nominatorUid]?.character === 'imp') {
    const inherited = handleDemonDeath(pubClone, secClone, false, nominatorUid);
    if (inherited) {
      secClone.dayLogs = secClone.dayLogs || {};
      secClone.dayLogs[roomState.dayNumber] = secClone.dayLogs[roomState.dayNumber] || {
        nominations: [],
        executedUid: null,
        abilityLogs: [],
      };
      secClone.dayLogs[roomState.dayNumber].abilityLogs =
        secClone.dayLogs[roomState.dayNumber].abilityLogs || [];
      secClone.dayLogs[roomState.dayNumber].abilityLogs!.push(
        `※ [시스템] 조건 충족으로 새로운 악마(임프)가 계승되었습니다.`
      );
    }
  }

  const winResult = checkWinCondition(pubClone, secClone);

  secClone.dayLogs = secClone.dayLogs || {};
  secClone.dayLogs[roomState.dayNumber] = {
    ...secClone.dayLogs[roomState.dayNumber],
    nominations: pubClone.nominationHistory || [],
    executedUid: pubClone.lastExecutedUid || null,
    abilityLogs: [
      ...(secClone.dayLogs[roomState.dayNumber]?.abilityLogs || []),
      `처녀(Virgin) 능력 발동: 지목자 ${nominatorName} 즉시 처형`,
    ],
  };

  const updates: Record<string, unknown> = {};
  let nextPublicLogs = appendPublicLog(pubClone.publicLogs, {
    dayNumber: roomState.dayNumber,
    phase: 'day',
    type: 'execution',
    message: `처녀 능력 발동! 지목자 ${nominatorName}님이 즉시 처형되었습니다.`,
  });

  if (winResult) {
    pubClone.status = 'end';
    pubClone.winner = winResult.winner;
    pubClone.winReason = winResult.reason;
    nextPublicLogs = appendPublicLog(nextPublicLogs, {
      dayNumber: roomState.dayNumber,
      phase: 'end',
      type: 'victory',
      message: `게임 종료! ${winResult.winner === 'good' ? '선 진영' : '악 진영'} 승리 (${winResult.reason})`,
    });

    const { winningPlayers, historyId, historyRecord } = buildEndGamePayload(
      pubClone,
      secClone,
      roomId,
      winResult
    );
    pubClone.winningPlayers = winningPlayers;
    updates[`history/${historyId}`] = historyRecord;
  } else {
    pubClone.status = 'night';
    pubClone.dayNumber += 1;

    updates[`public/rooms/${roomId}/usedNominators`] = [];
    updates[`public/rooms/${roomId}/usedTargets`] = [];
    updates[`public/rooms/${roomId}/nominationHistory`] = [];
  }

  updates[`public/rooms/${roomId}/status`] = pubClone.status;
  if (pubClone.status === 'night') {
    updates[`public/rooms/${roomId}/dayNumber`] = pubClone.dayNumber;
  } else if (pubClone.status === 'end') {
    updates[`public/rooms/${roomId}/winner`] = pubClone.winner;
    updates[`public/rooms/${roomId}/winReason`] = pubClone.winReason;
    updates[`public/rooms/${roomId}/winningPlayers`] = pubClone.winningPlayers;
  }

  updates[`public/rooms/${roomId}/players/${nominatorUid}/isDead`] = true;
  updates[`public/rooms/${roomId}/players/${nominatorUid}/hasGhostVote`] = true;
  updates[`public/rooms/${roomId}/lastExecutedUid`] = nominatorUid;
  updates[`public/rooms/${roomId}/publicLogs`] = nextPublicLogs;
  updates[`secret/rooms/${roomId}`] = secClone;

  return updates;
}
