import { useGameStore } from '../../store/gameStore';
import { useSecretData } from '../../hooks/useFirebaseSync';
import { database } from '../../lib/firebase';
import { ref, update } from 'firebase/database';
import { resolveNightActions, getNightSuggestions } from '../../lib/rulesEngine';
import { Button } from '../ui/button';
import { getRoleName } from '../../constants/roles';
import { useState, useCallback, useMemo } from 'react';
import { cn } from '../../lib/utils/cn';
import { buildEndGamePayload, handleDemonDeath, checkWinCondition } from '../../lib/gameLogic';
import { appendPublicLog } from '../../lib/publicLog';

import { TownSquare } from './TownSquare';

export function STNightDashboard() {
  const roomId = useGameStore(state => state.roomId);
  const roomState = useGameStore(state => state.roomState);
  const { secretState } = useSecretData(roomId, true);

  const [editedSuggestions, setEditedSuggestions] = useState<Record<string, string>>({});
  const [suggestionWarnings, setSuggestionWarnings] = useState<Record<string, string>>({});
  // ST가 수동으로 토글한 사망자 상태 (dayNumber별로 관리해 밤 행동 수신 시 덮어쓰이지 않도록 보존)
  const [manualDeathOverrides, setManualDeathOverrides] = useState<{
    dayNumber: number;
    map: Record<string, boolean>;
  }>({ dayNumber: -1, map: {} });

  // 밤 행동 시뮬레이션 결과를 useMemo로 파생 계산 (effect 내 불필요한 setState 제거)
  const nightSimulation = useMemo(() => {
    if (!roomState || !secretState) return null;
    const { newPublicState, newSecretState } = resolveNightActions(roomState, secretState);
    const autoDeaths = Object.keys(newPublicState.players).filter(
      (uid) => newPublicState.players[uid].isDead && !roomState.players[uid]?.isDead
    );
    const poisonedUid =
      Object.keys(newSecretState.players).find((uid) => newSecretState.players[uid].isPoisoned) ||
      null;

    let mayorTarget: { uid: string; isMisinformed: boolean } | null = null;
    const impEntry = Object.entries(secretState.players).find(
      ([uid, p]) => p.character === 'imp' && !roomState.players[uid]?.isDead
    );
    if (impEntry) {
      const impUid = impEntry[0];
      const impAction = secretState.nightActions?.[impUid];
      const impSecret = newSecretState.players[impUid];
      if (impAction?.targetUid) {
        const targetSecret = secretState.players[impAction.targetUid];
        if ((targetSecret?.fakeCharacter || targetSecret?.character) === 'mayor') {
          const isMisinformed = Boolean(impSecret?.isPoisoned || impSecret?.isDrunk);
          mayorTarget = { uid: impAction.targetUid, isMisinformed };
        }
      }
    }

    return { autoDeaths, poisonedUid, mayorTarget };
  }, [roomState, secretState]);

  const pendingPoisoned = nightSimulation?.poisonedUid ?? null;
  const mayorTargeted = nightSimulation?.mayorTarget ?? null;

  const pendingDeaths = useMemo(() => {
    const autoSet = new Set(nightSimulation?.autoDeaths || []);
    const activeOverrides =
      roomState && manualDeathOverrides.dayNumber === roomState.dayNumber
        ? manualDeathOverrides.map
        : {};

    Object.entries(activeOverrides).forEach(([uid, shouldDie]) => {
      if (shouldDie) autoSet.add(uid);
      else autoSet.delete(uid);
    });
    return Array.from(autoSet);
  }, [nightSimulation, manualDeathOverrides, roomState]);

  const handleUpdateSuggestion = useCallback((uid: string, msg: string) => {
    setEditedSuggestions((prev) => ({ ...prev, [uid]: msg }));
  }, []);

  const generateAutoSuggestions = useCallback(() => {
    if (!roomState || !secretState) return;
    const simPubState = structuredClone(roomState);
    pendingDeaths.forEach((uid) => {
      if (simPubState.players[uid]) simPubState.players[uid].isDead = true;
    });

    // 오늘 밤 독술사의 중독 대상(pendingPoisoned)을 시뮬레이션 상태에 반영
    const simSecState = structuredClone(secretState);
    Object.keys(simSecState.players).forEach((uid) => {
      simSecState.players[uid].isPoisoned = uid === pendingPoisoned;
    });

    const suggestions = getNightSuggestions(roomState, simSecState, simPubState);
    const newEdits: Record<string, string> = {};
    const newWarnings: Record<string, string> = {};
    Object.entries(suggestions).forEach(([uid, res]) => {
      newEdits[uid] = res.message;
      if (res.warning) newWarnings[uid] = res.warning;
    });
    setEditedSuggestions((prev) => ({ ...prev, ...newEdits }));
    setSuggestionWarnings((prev) => ({ ...prev, ...newWarnings }));
  }, [roomState, secretState, pendingDeaths, pendingPoisoned]);

  const toggleDeath = useCallback(
    (uid: string) => {
      if (!roomState) return;
      const currentlyDead = pendingDeaths.includes(uid);
      setManualDeathOverrides((prev) => ({
        dayNumber: roomState.dayNumber,
        map: {
          ...(prev.dayNumber === roomState.dayNumber ? prev.map : {}),
          [uid]: !currentlyDead,
        },
      }));
    },
    [roomState, pendingDeaths]
  );

  const finalizeNight = async () => {
    if (!roomState || !secretState || !roomId) return;
    const { newPublicState, newSecretState } = resolveNightActions(roomState, secretState);
    
    // 모든 플레이어에 대해 이번 밤의 행동과 ST 메시지를 기록
    Object.keys(newPublicState.players).forEach(uid => {
       const action = secretState.nightActions?.[uid];
       const targetName1 = action?.targetUid ? roomState.players[action.targetUid]?.name : null;
       const targetName2 = action?.target2Uid ? roomState.players[action.target2Uid]?.name : null;
       
       const actionText =
         targetName1 && targetName2
           ? `행동: ${targetName1}, ${targetName2} 선택`
           : targetName1
             ? `행동: ${targetName1} 선택`
             : `행동: 없음`;

       const msg = editedSuggestions[uid]?.trim();
       const finalText = msg
         ? `${actionText}\n수신 정보: ${msg}`
         : `${actionText}\n수신 정보: 없음`;

       newSecretState.players[uid].messageHistory = [
          ...(newSecretState.players[uid].messageHistory || []),
          finalText
       ];
    });

    Object.keys(newPublicState.players).forEach(uid => {
       const wasDeadBefore = roomState.players[uid].isDead;
       if (!wasDeadBefore) {
          const shouldBeDead = pendingDeaths.includes(uid);
          newPublicState.players[uid].isDead = shouldBeDead;
          if (shouldBeDead) newPublicState.players[uid].hasGhostVote = true;
       }
    });

    const impEntry = Object.entries(newSecretState.players).find(([, p]) => p.character === 'imp');
    if (impEntry) {
       const impUid = impEntry[0];
       const impAction = secretState.nightActions?.[impUid];
       
       if (impAction?.targetUid && impAction.targetUid !== impUid) {
          const targetUid = impAction.targetUid;
          const isTargetDeadBefore = roomState.players[targetUid].isDead;
          const isTargetDeadNow = newPublicState.players[targetUid].isDead;
          
          if (!isTargetDeadBefore && !isTargetDeadNow) {
             const targetSecret = newSecretState.players[targetUid];
             let reason = '수도승 보호 또는 군인 방어';
             if (newSecretState.players[impUid].isPoisoned || newSecretState.players[impUid].isDrunk) {
                reason = '임프 중독/취객 상태';
             } else if (targetSecret?.character === 'mayor') {
                reason = '시장 능력 무효화/대체';
             }
             const extraMsg = `\n  ※ [시스템] 공격 실패: ${roomState.players[targetUid]?.name} 생존 (${reason})`;
             const impMsgHist = newSecretState.players[impUid].messageHistory;
             if (impMsgHist && impMsgHist.length > 0) {
                impMsgHist[impMsgHist.length - 1] += extraMsg;
             }
          }
       }

       if (newPublicState.players[impUid]?.isDead) {
          const isStarpass = impAction?.targetUid === impUid;
          const inherited = handleDemonDeath(newPublicState, newSecretState, isStarpass, impUid);
          if (inherited) {
             const impMsgHist = newSecretState.players[impUid].messageHistory;
             if (impMsgHist && impMsgHist.length > 0) {
                impMsgHist[impMsgHist.length - 1] += `\n  ※ [시스템] 조건 충족으로 새로운 악마(임프)가 계승되었습니다.`;
             }
          }
       }
    }

    const updates: Record<string, unknown> = {};
    const winResult = checkWinCondition(newPublicState, newSecretState);
    
    // 다음 날 낮을 위한 생존자 카운트 및 사망자 기록
    const aliveGood = Object.values(newPublicState.players).filter(p => !p.isDead && newSecretState.players[p.uid]?.alignment === 'good').length;
    const aliveEvil = Object.values(newPublicState.players).filter(p => !p.isDead && newSecretState.players[p.uid]?.alignment === 'evil').length;
    const nightDeaths = Object.keys(newPublicState.players).filter(uid => newPublicState.players[uid].isDead && !roomState.players[uid].isDead).map(uid => newPublicState.players[uid].name);

    newSecretState.dayLogs = newSecretState.dayLogs || {};
    newSecretState.dayLogs[roomState.dayNumber] = {
       ...newSecretState.dayLogs[roomState.dayNumber],
       nominations: newSecretState.dayLogs[roomState.dayNumber]?.nominations || [],
       executedUid: newSecretState.dayLogs[roomState.dayNumber]?.executedUid || null,
       abilityLogs: newSecretState.dayLogs[roomState.dayNumber]?.abilityLogs || [],
       aliveGood,
       aliveEvil,
       nightDeaths
    };

    // 공용 보드용 공개 진행 로그 추가 (밤 사망자 발표 — 역할/원인 등 비공개 정보 제외)
    let nextPublicLogs = appendPublicLog(newPublicState.publicLogs, {
      dayNumber: roomState.dayNumber,
      phase: 'day',
      type: nightDeaths.length > 0 ? 'death' : 'phase',
      message:
        nightDeaths.length > 0
          ? `${roomState.dayNumber}일차 낮이 밝았습니다. 간밤에 ${nightDeaths.join(', ')}님이 사망했습니다.`
          : `${roomState.dayNumber}일차 낮이 밝았습니다. 간밤에 아무도 사망하지 않았습니다.`,
    });

    if (winResult) {
       newPublicState.status = 'end';
       newPublicState.winner = winResult.winner;
       newPublicState.winReason = winResult.reason;
       nextPublicLogs = appendPublicLog(nextPublicLogs, {
         dayNumber: roomState.dayNumber,
         phase: 'end',
         type: 'victory',
         message: `게임 종료! ${winResult.winner === 'good' ? '선 진영' : '악 진영'} 승리 (${winResult.reason})`,
       });

       const { winningPlayers, historyId, historyRecord } = buildEndGamePayload(
         newPublicState,
         newSecretState,
         roomId,
         winResult
       );
       newPublicState.winningPlayers = winningPlayers;
       updates[`history/${historyId}`] = historyRecord;
    } else {
       newPublicState.status = 'day';
    }

    newPublicState.publicLogs = nextPublicLogs;
    newSecretState.nightResults = {};
    newSecretState.nightActions = {};

    updates[`public/rooms/${roomId}`] = newPublicState;
    updates[`secret/rooms/${roomId}`] = newSecretState;
    await update(ref(database), updates);
  };

  const players = useMemo(() => 
    Object.values(roomState?.players || {}).sort((a, b) => a.seatIndex - b.seatIndex),
    [roomState?.players]
  );

  if (!roomState || !secretState) return null;

  const actions = secretState.nightActions || {};

  const isNight1 = roomState.dayNumber === 1;
  const allActionsCompleted = players.filter(p => !p.isDead).every(p => {
    const role = secretState.players[p.uid]?.character;
    const needsTarget = ['poisoner'].includes(role || '') || (role === 'ravenkeeper' && !isNight1) || (role === 'imp' && !isNight1) || (role === 'monk' && !isNight1);
    const needsTwoTargets = ['fortune_teller'].includes(role || '');
    const isButler = role === 'butler';
    if (!needsTarget && !needsTwoTargets && !isButler) return true;
    return actions[p.uid]?.status === 'completed';
  });

  return (
    <div className="w-full space-y-12 animate-fade-in pb-24 px-0 sm:px-0">
      <TownSquare secretState={secretState} />
      
      {/* 1. 행동 모니터링 Section */}
      <section className="bg-card p-8 rounded-[2.5rem] border border-border shadow-card relative overflow-hidden">
         <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 blur-3xl pointer-events-none"></div>
         <h3 className="text-xs font-black text-muted-foreground uppercase tracking-[0.4em] mb-8 border-b border-border pb-4">실시간 밤 행동 요약</h3>
         <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {players.filter(p => !p.isDead).map(p => {
               const action = actions[p.uid];
               const role = secretState.players[p.uid]?.character;
               const isNight1 = roomState.dayNumber === 1;
               const needsTarget = ['poisoner'].includes(role || '') || (role === 'ravenkeeper' && !isNight1) || (role === 'imp' && !isNight1) || (role === 'monk' && !isNight1);
               const needsTwoTargets = ['fortune_teller'].includes(role || '');
               const isButler = role === 'butler';

               if (!needsTarget && !needsTwoTargets && !isButler) return null;
               
               return (
                 <div key={p.uid} className="flex justify-between items-center bg-background p-4 rounded-2xl border border-border shadow-inner group">
                    <div className="flex flex-col">
                       <span className="text-xs text-muted-foreground font-bold uppercase tracking-widest">{getRoleName(role)}{secretState.players[p.uid]?.isRedHerring && <span className="text-rose-400 ml-1">(환각 대상)</span>}</span>
                       <span className="text-sm font-black text-foreground">{p.name}</span>
                    </div>
                    <div className="text-right">
                       {action?.status === 'completed' ? (
                          <div className="flex flex-col items-end">
                             <span className="text-xs text-primary font-black bg-primary/10 px-3 py-1 rounded-lg border border-primary/20 shadow-sm animate-fade-in">
                                {roomState.players[action.targetUid || '']?.name || '완료'}
                                {action.target2Uid && `, ${roomState.players[action.target2Uid]?.name}`}
                             </span>
                          </div>
                       ) : (
                          <span className="text-xs text-muted-foreground font-black animate-pulse italic uppercase tracking-wider">대기 중</span>
                       )}
                    </div>
                 </div>
               );
            })}
         </div>
      </section>

      {/* 2. 사망자 확정 Section */}
      <section className="bg-card p-8 rounded-[2.5rem] border border-border shadow-card relative overflow-hidden">
         <div className="absolute top-0 right-0 w-32 h-32 bg-rose-500/5 blur-3xl pointer-events-none"></div>
         <h3 className="text-xs font-black text-muted-foreground uppercase tracking-[0.4em] mb-8 border-b border-border pb-4">아침 사망자 명단 확정</h3>
         
         {mayorTargeted && (
            <div className="mb-6 bg-amber-500/10 border border-amber-500/30 p-5 rounded-2xl animate-pulse">
               <h4 className="text-amber-400 font-black uppercase text-sm mb-2">⚠️ 시장 타겟 알림</h4>
               <p className="text-xs text-amber-200/80 leading-relaxed">
                  임프가 시장(<span className="font-bold text-amber-400">{roomState.players[mayorTargeted.uid]?.name}</span>)을 공격했습니다. 
                  <br/>
                  시장의 능력에 따라 <strong>다른 사람을 대신 죽이거나, 아무도 죽지 않도록(생존 처리) 명단을 직접 변경</strong>할 수 있습니다.
                  {mayorTargeted.isMisinformed && <span className="block mt-1 text-rose-400">※ 주의: 현재 임프는 주정뱅이거나 중독 상태이므로, 시장의 능력이 올바르게 작동하지 않거나 킬 자체가 무효화될 수 있습니다.</span>}
               </p>
            </div>
         )}

         <div className="flex flex-wrap gap-3 mb-6">
            {players.map(p => (
               <button
                 key={p.uid}
                 onClick={() => toggleDeath(p.uid)}
                 className={cn(
                   "px-4 py-3 rounded-2xl text-sm font-black border transition-all duration-300 active:scale-95",
                   p.isDead ? "hidden" : (
                      pendingDeaths.includes(p.uid)
                      ? "bg-rose-600 border-rose-400 text-white shadow-lg shadow-rose-900/40 z-10"
                      : "bg-background border-border text-muted-foreground hover:border-border"
                   )
                 )}
               >
                  {p.name} {pendingDeaths.includes(p.uid) ? '사망' : '생존'}
               </button>
            ))}
         </div>
         <div className="flex items-start gap-2 bg-background p-4 rounded-xl border border-border">
            <span className="text-amber-500 text-xs">ℹ️</span>
            <p className="text-xs text-muted-foreground leading-relaxed italic">
               시스템이 악마의 공격을 계산하여 제안했습니다. 시장의 능력 발동이나 군인의 생존 등 변수가 있다면 위 명단을 직접 수정하세요. 붉은색으로 표시된 인원들이 다음 아침에 사망한 것으로 발표됩니다.
            </p>
         </div>
      </section>

      {/* 3. 플레이어 정보 전송 Section */}
      <section className="bg-card p-8 rounded-[2.5rem] border border-border shadow-card relative overflow-hidden">
         <div className="absolute top-0 right-0 w-32 h-32 bg-primary/5 blur-3xl pointer-events-none"></div>
         <div className="flex justify-between items-center mb-8 border-b border-border pb-4">
            <h3 className="text-xs font-black text-muted-foreground uppercase tracking-[0.4em]">개별 정보 메시지 작성</h3>
            <button 
               onClick={generateAutoSuggestions}
               disabled={!allActionsCompleted}
               className="text-xs font-black bg-primary text-black px-4 py-1.5 rounded-full hover:bg-sky-400 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-primary transition-all active:scale-95 shadow-lg shadow-sky-950/40 uppercase tracking-tighter"
            >
               자동 제안 생성
            </button>
         </div>
         
         <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {players.map(p => {
               const secret = secretState.players[p.uid];
               return (
                 <div key={p.uid} className="space-y-3 group bg-background p-4 rounded-2xl border border-transparent hover:border-border transition-colors">
                    <div className="flex justify-between items-center">
                       <div className="flex items-center gap-3">
                          <div className={cn("w-2 h-2 rounded-full shadow-sm", p.isDead ? "bg-slate-700" : "bg-emerald-500 shadow-emerald-500/20")}></div>
                          <span className="text-sm font-black text-foreground">
                             {p.name} 
                             <span className="text-xs text-muted-foreground font-bold ml-2 tracking-widest">
                               ({getRoleName(secret?.character)})
                               {secret?.character === 'drunk' && secret?.fakeCharacter && ` -> (${getRoleName(secret.fakeCharacter)})`}
                             </span>
                          </span>
                       </div>
                       <div className="flex gap-1.5">
                          {secret?.isRedHerring && <span className="text-xs bg-rose-950 text-rose-300 border border-rose-900/50 px-2 py-0.5 rounded-full font-black uppercase shadow-sm">환각 대상</span>}
                          {secret?.character === 'dead_imp' && <span className="text-xs bg-rose-950 text-rose-500 border border-rose-900/50 px-2 py-0.5 rounded-full font-black uppercase shadow-sm">구 임프</span>}
                          {secret?.character === 'imp' && <span className="text-xs bg-rose-600 text-white border border-rose-500 px-2 py-0.5 rounded-full font-black uppercase shadow-sm animate-pulse">현 임프</span>}
                          {secret?.isUsed && <span className="text-xs bg-muted text-muted-foreground border border-border px-2 py-0.5 rounded-full font-black uppercase shadow-sm">사용됨</span>}
                          {pendingPoisoned === p.uid && <span className="text-xs bg-purple-600/20 text-purple-400 border border-purple-600/30 px-2 py-0.5 rounded-full font-black uppercase shadow-sm animate-pulse">독</span>}
                          {secret?.isDrunk && <span className="text-xs bg-amber-600/20 text-amber-500 border border-amber-600/30 px-2 py-0.5 rounded-full font-black uppercase shadow-sm">취함</span>}
                          {p.isDead && p.hasGhostVote && <span className="text-xs bg-amber-500/20 text-amber-400 border border-amber-500/30 px-2 py-0.5 rounded-full font-black uppercase animate-pulse">유령 표</span>}
                       </div>
                    </div>
                    {suggestionWarnings[p.uid] && (
                       <div className="bg-amber-500/10 border border-amber-500/30 p-3 rounded-xl mb-2 animate-pulse">
                          <p className="text-[10px] text-amber-400 font-bold leading-relaxed">⚠️ {suggestionWarnings[p.uid]}</p>
                       </div>
                    )}
                    {actions[p.uid] && (
                       <div className="bg-emerald-950/20 border border-emerald-900/30 p-2.5 rounded-xl mb-2">
                          <p className="text-xs text-emerald-400 font-bold">
                             👉 지목 대상: <span className="text-white">{[actions[p.uid].targetUid, actions[p.uid].target2Uid].filter(Boolean).map(uid => {
                                const targetName = roomState.players[uid as string]?.name || '알 수 없음';
                                const targetRole = secretState.players[uid as string]?.character;
                                return `${targetName}(${getRoleName(targetRole)})`;
                             }).join(', ') || '지목 안함 (확인 완료)'}</span>
                          </p>
                       </div>
                    )}
                    <textarea
                      placeholder={`${p.name}님에게 전달할 비밀 정보를 입력하세요...`}
                      value={editedSuggestions[p.uid] || ''}
                      onChange={(e) => handleUpdateSuggestion(p.uid, e.target.value)}
                      className="w-full bg-background border border-border rounded-xl p-4 text-xs text-foreground focus:border-primary/50 focus:bg-card outline-none min-h-[80px] custom-scrollbar transition-all shadow-inner"
                    />
                    {secret?.messageHistory && secret.messageHistory.length > 0 && (
                       <details className="mt-3 group/details">
                          <summary className="text-xs font-bold text-muted-foreground cursor-pointer uppercase tracking-widest hover:text-primary transition-colors list-none flex items-center justify-between bg-card p-2.5 rounded-xl border border-border">
                             과거 전송 기록 열람
                             <span className="text-[10px] bg-muted px-2 py-0.5 rounded-full text-muted-foreground">{secret.messageHistory.length}</span>
                          </summary>
                          <div className="mt-3 space-y-2 max-h-40 overflow-y-auto custom-scrollbar pr-1 pl-1">
                             {secret.messageHistory.map((msg: string, idx: number) => (
                                <div key={idx} className="bg-background p-3 rounded-xl border border-border">
                                   <span className="text-[10px] text-primary font-black mb-1 block uppercase tracking-widest">{idx + 1}일차</span>
                                   <p className="text-xs text-muted-foreground whitespace-pre-wrap leading-relaxed">{msg}</p>
                                </div>
                             ))}
                          </div>
                       </details>
                    )}
                 </div>
               );
            })}
         </div>
      </section>

      <Button onClick={finalizeNight} variant="default" size="lg" className="w-full h-24 font-black uppercase tracking-[0.4em] text-2xl shadow-card border-transparent shadow-sky-950/50 hover:scale-[1.01] active:scale-[0.99] transition-all">
         아침을 깨우기
      </Button>
    </div>
  );
}
