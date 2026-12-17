import type { PublicRoomState, SecretRoomState } from '../types/game';
import type { RoleType } from '../types/character';
import { getRoleName, TROUBLE_BREWING_ROLES } from '../constants/roles';

const isDemon = (character: RoleType | null) => character === 'imp';
const isEvil = (alignment: string | null) => alignment === 'evil';

const TOWNSFOLK_IDS = new Set<RoleType>(
  TROUBLE_BREWING_ROLES.filter((r) => r.type === 'townsfolk').map((r) => r.id)
);
const OUTSIDER_IDS = new Set<RoleType>(
  TROUBLE_BREWING_ROLES.filter((r) => r.type === 'outsider').map((r) => r.id)
);
const MINION_IDS = new Set<RoleType>(
  TROUBLE_BREWING_ROLES.filter((r) => r.type === 'minion').map((r) => r.id)
);

function pickRandom<T>(items: T[]): T | undefined {
  if (items.length === 0) return undefined;
  return items[Math.floor(Math.random() * items.length)];
}

/**
 * 중독/취객 상태의 첫날 정보 직업(세탁부/사서/조사관)에게 그럴듯한 오정보를 생성합니다.
 */
function buildMisinformedPairMessage(
  uid: string,
  pubPlayers: PublicRoomState['players'],
  fakeRolePool: RoleType[]
): string | null {
  const others = Object.keys(pubPlayers).filter((pUid) => pUid !== uid);
  if (others.length < 2) return null;
  const shuffled = [...others].sort(() => Math.random() - 0.5);
  const fakeRole = pickRandom(fakeRolePool);
  if (!fakeRole) return null;
  return `${pubPlayers[shuffled[0]]?.name} 또는 ${pubPlayers[shuffled[1]]?.name} 중 한 명은 ${getRoleName(fakeRole)}입니다.`;
}

/**
 * Trouble Brewing 정보 직업들에 대한 오정보/진실 정보를 생성하는 핵심 엔진
 */
export function getNightSuggestions(
  publicState: PublicRoomState,
  secretState: SecretRoomState,
  newPublicState: PublicRoomState = publicState
) {
  const suggestions: Record<string, { message: string; warning?: string }> = {};
  const { players: secretPlayers, evilInfo } = secretState;
  const { players: pubPlayers, dayNumber, lastExecutedUid } = publicState;
  const orderedPubPlayers = Object.values(pubPlayers).sort((a, b) => a.seatIndex - b.seatIndex);
  const orderedNewPubPlayers = Object.values(newPublicState.players).sort(
    (a, b) => a.seatIndex - b.seatIndex
  );

  Object.entries(secretPlayers).forEach(([uid, player]) => {
    const isMisinformed = player.isPoisoned || player.isDrunk;
    const effectiveCharacter = player.isDrunk ? player.fakeCharacter : player.character;

    if (!effectiveCharacter) return;

    // 임프의 공격으로 밤에 사망한 경우 정보 수신 차단 (단, 레이븐키퍼는 사망해야 능력이 발동되므로 예외)
    if (newPublicState.players[uid]?.isDead && effectiveCharacter !== 'ravenkeeper') return;

    switch (effectiveCharacter) {
      case 'washerwoman': {
        if (dayNumber === 1) {
          // 룰북 준수: 외부인이 아닌 실제 마을 주민(Townsfolk)만 대상으로 선정
          const townsfolk = Object.entries(secretPlayers).filter(
            ([pUid, p]) =>
              pUid !== uid &&
              p.character !== null &&
              TOWNSFOLK_IDS.has(p.character) &&
              p.character !== 'washerwoman'
          );
          if (isMisinformed) {
            const fakePool = Array.from(TOWNSFOLK_IDS).filter((id) => id !== 'washerwoman');
            const fakeMsg = buildMisinformedPairMessage(uid, pubPlayers, fakePool);
            if (fakeMsg) {
              suggestions[uid] = { message: fakeMsg };
            }
          } else if (townsfolk.length > 0) {
            const target = pickRandom(townsfolk);
            const decoyCandidates = Object.entries(secretPlayers).filter(
              ([pUid]) => pUid !== uid && pUid !== target?.[0]
            );
            const decoy = pickRandom(decoyCandidates);
            if (target && decoy) {
              const msg = `${pubPlayers[target[0]]?.name} 또는 ${pubPlayers[decoy[0]]?.name} 중 한 명은 ${getRoleName(target[1].character)}입니다.`;
              const hasSpyOrRecluse =
                secretPlayers[target[0]]?.character === 'spy' ||
                secretPlayers[target[0]]?.character === 'recluse' ||
                secretPlayers[decoy[0]]?.character === 'spy' ||
                secretPlayers[decoy[0]]?.character === 'recluse';
              suggestions[uid] = {
                message: msg,
                warning: hasSpyOrRecluse
                  ? '제안된 플레이어 중에 스파이 또는 은둔자가 있습니다. 직업 정보를 다르게 알려줄지 판단하세요.'
                  : undefined,
              };
            }
          }
        }
        break;
      }

      case 'librarian': {
        if (dayNumber === 1) {
          const outsiders = Object.entries(secretPlayers).filter(
            ([pUid, p]) => pUid !== uid && p.character !== null && OUTSIDER_IDS.has(p.character)
          );
          if (isMisinformed) {
            const fakeMsg = buildMisinformedPairMessage(uid, pubPlayers, Array.from(OUTSIDER_IDS));
            suggestions[uid] = {
              message: fakeMsg || '이 게임에 외부인은 없습니다.',
            };
          } else if (outsiders.length > 0) {
            const target = pickRandom(outsiders);
            const decoyCandidates = Object.entries(secretPlayers).filter(
              ([pUid]) => pUid !== uid && pUid !== target?.[0]
            );
            const decoy = pickRandom(decoyCandidates);
            if (target && decoy) {
              const msg = `${pubPlayers[target[0]]?.name} 또는 ${pubPlayers[decoy[0]]?.name} 중 한 명은 ${getRoleName(target[1].character)}입니다.`;
              const hasSpyOrRecluse =
                secretPlayers[target[0]]?.character === 'spy' ||
                secretPlayers[target[0]]?.character === 'recluse' ||
                secretPlayers[decoy[0]]?.character === 'spy' ||
                secretPlayers[decoy[0]]?.character === 'recluse';
              suggestions[uid] = {
                message: msg,
                warning: hasSpyOrRecluse
                  ? '제안된 플레이어 중에 스파이 또는 은둔자가 있습니다. 직업 정보를 다르게 알려줄지 판단하세요.'
                  : undefined,
              };
            }
          } else {
            suggestions[uid] = { message: '이 게임에 외부인은 없습니다.' };
          }
        }
        break;
      }

      case 'investigator': {
        if (dayNumber === 1) {
          const minions = Object.entries(secretPlayers).filter(
            ([pUid, p]) => pUid !== uid && p.character !== null && MINION_IDS.has(p.character)
          );
          if (isMisinformed) {
            const fakeMsg = buildMisinformedPairMessage(uid, pubPlayers, Array.from(MINION_IDS));
            if (fakeMsg) {
              suggestions[uid] = { message: fakeMsg };
            }
          } else if (minions.length > 0) {
            const target = pickRandom(minions);
            const decoyCandidates = Object.entries(secretPlayers).filter(
              ([pUid]) => pUid !== uid && pUid !== target?.[0]
            );
            const decoy = pickRandom(decoyCandidates);
            if (target && decoy) {
              const msg = `${pubPlayers[target[0]]?.name} 또는 ${pubPlayers[decoy[0]]?.name} 중 한 명은 ${getRoleName(target[1].character)}입니다.`;
              const hasSpyOrRecluse =
                secretPlayers[target[0]]?.character === 'spy' ||
                secretPlayers[target[0]]?.character === 'recluse' ||
                secretPlayers[decoy[0]]?.character === 'spy' ||
                secretPlayers[decoy[0]]?.character === 'recluse';
              suggestions[uid] = {
                message: msg,
                warning: hasSpyOrRecluse
                  ? '제안된 플레이어 중에 스파이 또는 은둔자가 있습니다. 직업 정보를 다르게 알려줄지 판단하세요.'
                  : undefined,
              };
            }
          }
        }
        break;
      }

      case 'chef': {
        if (dayNumber === 1) {
          let evilPairs = 0;
          let hasSpyOrRecluse = false;
          for (let i = 0; i < orderedPubPlayers.length; i++) {
            const current = orderedPubPlayers[i];
            const next = orderedPubPlayers[(i + 1) % orderedPubPlayers.length];
            const char1 = secretPlayers[current.uid]?.character;
            const char2 = secretPlayers[next.uid]?.character;
            if (char1 === 'spy' || char1 === 'recluse' || char2 === 'spy' || char2 === 'recluse') {
              hasSpyOrRecluse = true;
            }
            if (
              isEvil(secretPlayers[current.uid]?.alignment) &&
              isEvil(secretPlayers[next.uid]?.alignment)
            ) {
              evilPairs++;
            }
          }
          suggestions[uid] = {
            message: `악의 진영 이웃 쌍의 수: ${isMisinformed ? (evilPairs + 1) % 3 : evilPairs}`,
            warning: hasSpyOrRecluse
              ? '스파이 또는 은둔자가 포함되어 있습니다. 쌍의 수를 다르게 알려줄지 판단하세요.'
              : undefined,
          };
        }
        break;
      }

      case 'empath': {
        // 룰북 준수: 밤 사망(임프 공격) 결과가 반영된 newPublicState 기준으로 살아있는 양옆 이웃 판정
        const alivePlayers = orderedNewPubPlayers.filter((p) => !p.isDead || p.uid === uid);
        const myIndex = alivePlayers.findIndex((p) => p.uid === uid);
        if (myIndex !== -1 && alivePlayers.length >= 2) {
          const prevPlayer = alivePlayers[(myIndex - 1 + alivePlayers.length) % alivePlayers.length];
          const nextPlayer = alivePlayers[(myIndex + 1) % alivePlayers.length];
          let evilCount = 0;
          let hasSpyOrRecluse = false;

          const char1 = secretPlayers[prevPlayer.uid]?.character;
          const char2 = secretPlayers[nextPlayer.uid]?.character;
          if (char1 === 'spy' || char1 === 'recluse' || char2 === 'spy' || char2 === 'recluse') {
            hasSpyOrRecluse = true;
          }

          if (isEvil(secretPlayers[prevPlayer.uid]?.alignment)) evilCount++;
          if (prevPlayer.uid !== nextPlayer.uid && isEvil(secretPlayers[nextPlayer.uid]?.alignment)) {
            evilCount++;
          }
          suggestions[uid] = {
            message: `당신의 양옆에 있는 악마 기운: ${isMisinformed ? (evilCount === 0 ? 1 : 0) : evilCount}`,
            warning: hasSpyOrRecluse
              ? '양옆에 스파이 또는 은둔자가 있습니다. 악마 기운의 수를 다르게 알려줄지 판단하세요.'
              : undefined,
          };
        }
        break;
      }

      case 'undertaker': {
        if (lastExecutedUid) {
          const realRole = secretPlayers[lastExecutedUid]?.character;
          const fakeRoles: RoleType[] = ['imp', 'poisoner', 'fortune_teller', 'mayor'];
          const hasSpyOrRecluse = realRole === 'spy' || realRole === 'recluse';
          suggestions[uid] = {
            message: `오늘 처형된 자의 정체: ${isMisinformed ? getRoleName(pickRandom(fakeRoles)) : getRoleName(realRole)}`,
            warning: hasSpyOrRecluse
              ? '처형된 자가 스파이 또는 은둔자입니다. 다른 직업으로 알려줄지 판단하세요.'
              : undefined,
          };
        }
        break;
      }

      case 'fortune_teller': {
        const action = secretState.nightActions?.[uid];
        if (action?.targetUid && action?.target2Uid) {
          const char1 = secretPlayers[action.targetUid]?.character;
          const char2 = secretPlayers[action.target2Uid]?.character;
          const isT1Evil = isDemon(char1) || Boolean(secretPlayers[action.targetUid]?.isRedHerring);
          const isT2Evil = isDemon(char2) || Boolean(secretPlayers[action.target2Uid]?.isRedHerring);
          const realAnswer = isT1Evil || isT2Evil;

          const hasSpyOrRecluse =
            char1 === 'spy' || char1 === 'recluse' || char2 === 'spy' || char2 === 'recluse';

          suggestions[uid] = {
            message: (isMisinformed ? !realAnswer : realAnswer) ? 'Yes' : 'No',
            warning: hasSpyOrRecluse
              ? '대상 중에 스파이 또는 은둔자가 포함되어 있습니다. 악마 판정 결과를 다르게 알려줄지 판단하세요.'
              : undefined,
          };
        }
        break;
      }

      case 'ravenkeeper': {
        const wasAlive = !publicState.players[uid]?.isDead;
        const isDeadNow = newPublicState.players[uid]?.isDead;
        if (wasAlive && isDeadNow) {
          const rAction = secretState.nightActions?.[uid];
          if (rAction?.targetUid) {
            const targetCharacter = secretPlayers[rAction.targetUid]?.character;
            const fakeRoles: RoleType[] = ['imp', 'poisoner', 'fortune_teller', 'mayor'];
            const charName = isMisinformed
              ? getRoleName(pickRandom(fakeRoles))
              : getRoleName(targetCharacter);
            const hasSpyOrRecluse = targetCharacter === 'spy' || targetCharacter === 'recluse';

            suggestions[uid] = {
              message: `당신이 밤에 사망하여 선택한 자의 정체를 확인합니다: ${charName}`,
              warning: hasSpyOrRecluse
                ? '확인한 대상이 스파이 또는 은둔자입니다. 다른 직업으로 알려줄지 판단하세요.'
                : undefined,
            };
          }
        }
        break;
      }

      case 'butler': {
        const butlerAction = secretState.nightActions?.[uid];
        if (butlerAction?.targetUid) {
          suggestions[uid] = {
            message: `당신이 선택한 주인: ${pubPlayers[butlerAction.targetUid]?.name}`,
          };
        }
        break;
      }
    }
  });

  if (dayNumber === 1 && evilInfo) {
    const minionNames = evilInfo.minionUids.map((u) => pubPlayers[u]?.name).join(', ');
    suggestions[evilInfo.demonUid] = {
      message: `[악마 정보] 하수인: ${minionNames || '없음'} | 가짜직업: ${evilInfo.bluffs.map((b) => getRoleName(b)).join(', ')}`,
    };
    evilInfo.minionUids.forEach((mUid) => {
      suggestions[mUid] = {
        message: `[하수인 정보] 악마: ${pubPlayers[evilInfo.demonUid]?.name}`,
      };
    });
  }

  return suggestions;
}

export function resolveNightActions(publicState: PublicRoomState, secretState: SecretRoomState) {
  const newPublicState: PublicRoomState = structuredClone(publicState);
  const newSecretState: SecretRoomState = structuredClone(secretState);
  const actions = newSecretState.nightActions || {};
  const protectedUids = new Set<string>();

  // 1. 기존 중독 상태 초기화 후 독술사 중독 적용
  Object.keys(newSecretState.players).forEach((uid) => {
    newSecretState.players[uid].isPoisoned = false;
  });

  Object.entries(actions).forEach(([uid, action]) => {
    const p = newSecretState.players[uid];
    if (p?.character === 'poisoner' && !p.isPoisoned && !p.isDrunk && !newPublicState.players[uid]?.isDead) {
      if (action.targetUid && newSecretState.players[action.targetUid]) {
        newSecretState.players[action.targetUid].isPoisoned = true;
      }
    }
  });

  // 2. 수도승 보호 적용
  Object.entries(actions).forEach(([uid, action]) => {
    const p = newSecretState.players[uid];
    if (p?.character === 'monk' && !p.isPoisoned && !p.isDrunk && !newPublicState.players[uid]?.isDead) {
      if (action.targetUid) protectedUids.add(action.targetUid);
    }
  });

  // 3. 임프 공격 적용 (군인은 비중독·비취객 상태일 때만 방어 성공)
  Object.entries(actions).forEach(([uid, action]) => {
    const p = newSecretState.players[uid];
    if (
      p?.character === 'imp' &&
      !p.isPoisoned &&
      !p.isDrunk &&
      !newPublicState.players[uid]?.isDead &&
      publicState.dayNumber > 1
    ) {
      if (action.targetUid && !protectedUids.has(action.targetUid) && newPublicState.players[action.targetUid]) {
        const targetSecret = newSecretState.players[action.targetUid];
        const isProtectedSoldier =
          targetSecret?.character === 'soldier' && !targetSecret.isPoisoned && !targetSecret.isDrunk;
        if (!isProtectedSoldier) {
          newPublicState.players[action.targetUid].isDead = true;
          newPublicState.players[action.targetUid].hasGhostVote = true;
        }
      }
    }
  });

  // 4. 집사 주인 선택 반영
  Object.entries(actions).forEach(([uid, action]) => {
    const p = newSecretState.players[uid];
    if (!p) return;
    const effectiveCharacter = p.fakeCharacter || p.character;
    if (effectiveCharacter === 'butler' && !newPublicState.players[uid]?.isDead) {
      if (action.targetUid) newSecretState.players[uid].butlerMasterUid = action.targetUid;
    }
  });

  // 5. 이번 밤의 중독 상태가 반영된 newSecretState 기준으로 정보 제안 생성
  const suggestions = getNightSuggestions(publicState, newSecretState, newPublicState);
  newSecretState.nightResults = { ...(newSecretState.nightResults || {}), ...suggestions };

  newSecretState.nightActions = {};
  return { newPublicState, newSecretState };
}
