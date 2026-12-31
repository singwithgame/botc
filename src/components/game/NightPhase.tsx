import { useGameStore } from '../../store/gameStore';
import { usePlayerSecretData, useSecretData } from '../../hooks/useFirebaseSync';
import { database } from '../../lib/firebase';
import { ref, update } from 'firebase/database';
import { useAuth } from '../../hooks/useAuth';
import { Button } from '../ui/button';
import { STNightDashboard } from './STNightDashboard';
import { useState } from 'react';
import { cn } from '../../lib/utils/cn';
import { TownSquare } from './TownSquare';
import { PlayerIdentity } from './shared/PlayerIdentity';
import { PlayerRecords } from './shared/PlayerRecords';
import { createDummyMathProblem, isDummyMathAnswerCorrect } from '../../lib/nightDummy';

export function NightPhase({ isST }: { isST: boolean }) {
  const { user } = useAuth();
  const { roomId, roomState } = useGameStore();
  const { playerSecret } = usePlayerSecretData(roomId, isST ? null : user?.uid || null);
  const isSpy = !isST && playerSecret?.character === 'spy';
  const { secretState } = useSecretData(roomId, isSpy);
  const [targetUid, setTargetUid] = useState<string | null>(null);
  const [target2Uid, setTarget2Uid] = useState<string | null>(null);
  const [isConfirmed, setIsConfirmed] = useState(false);
  // 비능력자 위장용 로컬 두 자리 덧셈 문제 상태 (화면 터치 횟수 메타 유출 방지)
  const [dummyProblem] = useState(() => createDummyMathProblem());
  const [dummyAnswer, setDummyAnswer] = useState('');

  if (!roomState || !user || !roomId) return null;

  const myRole = playerSecret?.fakeCharacter || playerSecret?.character;

  const handleConfirmAction = async () => {
    const updates: Record<string, unknown> = {};
    updates[`secret/rooms/${roomId}/nightActions/${user.uid}`] = {
      targetUid,
      target2Uid,
      status: 'completed'
    };
    await update(ref(database), updates);
    setIsConfirmed(true);
  };

  if (isST) return <STNightDashboard />;

  const players = Object.values(roomState.players).sort((a, b) => a.seatIndex - b.seatIndex);
  const myPlayer = roomState.players[user.uid];
  const isNight1 = roomState.dayNumber === 1;
  const isDead = myPlayer?.isDead;

  const needsTarget = !isDead && (['poisoner'].includes(myRole || '') || (myRole === 'ravenkeeper' && !isNight1) || (myRole === 'imp' && !isNight1) || (myRole === 'monk' && !isNight1));
  const needsTwoTargets = !isDead && ['fortune_teller'].includes(myRole || '');
  const isButler = !isDead && myRole === 'butler';
  const needsDummyAction = !needsTarget && !needsTwoTargets && !isButler;
  const isDummySolved = isDummyMathAnswerCorrect(dummyProblem, dummyAnswer);
  const expectedDummyLength = String(dummyProblem.x + dummyProblem.y).length;
  const showDummyMismatch = dummyAnswer.length >= expectedDummyLength && !isDummySolved;
  const isConfirmDisabled =
    (needsTarget && !targetUid) ||
    (needsTwoTargets && (!targetUid || !target2Uid)) ||
    (isButler && !targetUid) ||
    (needsDummyAction && !isDummySolved);

  const evilNames = playerSecret?.evilTeamInfo ? [playerSecret.evilTeamInfo.demonName, ...playerSecret.evilTeamInfo.minionNames] : [];

  const selectablePlayers = players.filter(p => {
    if (myRole === 'imp') {
      const aliveMinions = players.filter(mp => !mp.isDead && playerSecret?.evilTeamInfo?.minionNames.includes(mp.name)).length > 0;
      if (p.uid === user.uid) return aliveMinions; // Can only select self if alive minions exist
      return true; // Imp can target anyone, including dead players (wasting a kill)
    }
    if (p.uid === user.uid) return false;
    
    if (myRole === 'monk' && p.isDead) return false;
    if (myRole === 'ravenkeeper' && p.isDead) return false;
    if (myRole === 'butler' && p.isDead) return false;

    if (myRole === 'poisoner' && evilNames.includes(p.name)) return false;
    return true;
  });

  return (
    <div className="flex flex-col gap-6 w-full max-w-lg animate-fade-in pb-20 px-0 sm:px-0">

      {/* 1. 비밀 정보관 (Player Identity — 엿보기 방지 기본 숨김 + hold 모드) */}
      {!isST && (
        <PlayerIdentity
          character={playerSecret?.character || null}
          fakeCharacter={playerSecret?.fakeCharacter}
          alignment={playerSecret?.alignment || null}
          evilTeamInfo={playerSecret?.evilTeamInfo}
          playerName={myPlayer?.name}
        />
      )}
      {/* 2. 마을 광장 (Town Square) */}
      <TownSquare secretState={secretState} playerSecret={playerSecret} />

      {/* 3. 밤 단계 Action Selection UI */}
      <div className="bg-card p-6 sm:p-8 rounded-[3rem] border border-border backdrop-blur shadow-card text-center space-y-6 sm:space-y-8 relative overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-sky-500/50 to-transparent"></div>
        
        <div className="space-y-2">
           <p className="text-xs font-black text-muted-foreground uppercase tracking-[0.4em]">Current Phase</p>
           <h2 className="text-3xl sm:text-4xl font-black text-white uppercase tracking-tighter italic font-serif">The Night Deepens</h2>
        </div>

        {isConfirmed ? (
           <div className="py-10 sm:py-12 px-6 bg-background rounded-[2.5rem] border border-border shadow-inner space-y-4">
              <div className="w-16 h-16 bg-primary/20 rounded-full flex items-center justify-center mx-auto mb-6">
                 <div className="w-8 h-8 bg-primary rounded-full animate-ping opacity-40"></div>
                 <div className="w-4 h-4 bg-primary rounded-full absolute"></div>
              </div>
              <p className="text-primary font-black uppercase tracking-widest text-sm">Action Transmitted</p>
              <p className="text-muted-foreground text-sm sm:text-xs leading-relaxed break-keep-all">스토리텔러가 밤의 결산을 마치고 아침을 깨울 때까지 기다려 주세요.</p>
           </div>
        ) : (
           <div className="space-y-6 sm:space-y-8 animate-fade-in">
              {needsTarget || needsTwoTargets || isButler ? (
                 <div className="space-y-4 sm:space-y-6">
                    <p className="text-sm sm:text-xs font-black text-muted-foreground uppercase tracking-widest">{isButler ? '주인을 선택하세요' : '능력을 사용할 대상을 선택하세요'}</p>
                    <div className="grid grid-cols-2 gap-2 pr-2">
                       {selectablePlayers.map(p => (
                          <button
                            key={p.uid}
                            onClick={() => {
                               if (needsTwoTargets) {
                                  if (targetUid === p.uid) setTargetUid(null);
                                  else if (!targetUid) setTargetUid(p.uid);
                                  else if (target2Uid === p.uid) setTarget2Uid(null);
                                  else if (!target2Uid) setTarget2Uid(p.uid);
                               } else {
                                  setTargetUid(targetUid === p.uid ? null : p.uid);
                               }
                            }}
                            className={cn(
                               "p-3 sm:p-4 rounded-2xl border text-sm sm:text-xs font-black uppercase transition-all truncate outline-none",
                               (targetUid === p.uid || target2Uid === p.uid)
                                ? "bg-primary border-sky-400 text-white shadow-lg shadow-sky-900/40"
                                : "bg-background border-border text-muted-foreground hover:border-slate-600 focus-visible:ring-2 focus-visible:ring-sky-500"
                            )}
                          >
                             {p.name}
                          </button>
                       ))}
                    </div>
                 </div>
              ) : (
                 <div className="py-6 sm:py-8 px-5 bg-background rounded-[2rem] sm:rounded-[2.5rem] border border-border shadow-inner space-y-5">
                    <div className="space-y-1.5">
                       <p className="text-foreground text-sm font-bold leading-relaxed break-keep-all">
                          오늘 밤은 별도의 능력 선택이 필요하지 않습니다.
                       </p>
                       <p className="text-muted-foreground text-xs leading-relaxed break-keep-all">
                          주변에서 화면 터치로 정체를 추측하지 못하도록 위장 계산을 완료해 주세요.
                       </p>
                    </div>

                    <div className="flex items-center justify-center gap-3">
                       <span className="px-4 py-3 rounded-2xl bg-card border border-border text-lg sm:text-xl font-black font-mono text-foreground tracking-wider">
                          {dummyProblem.x} + {dummyProblem.y} =
                       </span>
                       <input
                         type="text"
                         inputMode="numeric"
                         pattern="[0-9]*"
                         maxLength={3}
                         autoComplete="off"
                         aria-label="위장 덧셈 문제 정답"
                         placeholder="정답"
                         value={dummyAnswer}
                         onChange={(e) => setDummyAnswer(e.target.value.replace(/[^0-9]/g, ''))}
                         onKeyDown={(e) => {
                           if (e.key === 'Enter' && isDummySolved) {
                             e.preventDefault();
                             void handleConfirmAction();
                           }
                         }}
                         className="w-24 py-3 px-3 rounded-2xl bg-card border border-border text-center text-lg sm:text-xl font-black font-mono text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/30 transition-all"
                       />
                    </div>

                    <p
                      className={cn(
                        'text-xs font-bold min-h-4 transition-colors',
                        isDummySolved
                          ? 'text-primary'
                          : showDummyMismatch
                            ? 'text-rose-400'
                            : 'text-muted-foreground'
                      )}
                    >
                      {isDummySolved
                        ? '위장 확인 완료 · 아래 확정 버튼을 눌러주세요.'
                        : showDummyMismatch
                          ? '정답이 일치하지 않습니다. 다시 계산해 주세요.'
                          : '정답을 입력하면 확정 버튼이 활성화됩니다.'}
                    </p>
                 </div>
              )}
              
              <Button 
                 onClick={handleConfirmAction} 
                 variant="default" 
                 size="lg" 
                 className="w-full h-14 sm:h-16 text-base sm:text-lg font-black uppercase tracking-widest shadow-card border-transparent"
                 disabled={isConfirmDisabled}
              >
                 밤 행동 확정 (Confirm)
              </Button>
           </div>
        )}
      </div>

      {/* 4. 기록 (Player Records — 엿보기 방지 기본 접힘) */}
      {!isST && (
        <PlayerRecords 
          messageHistory={playerSecret?.messageHistory}
          defaultOpen={false}
        />
      )}
    </div>
  );
}
