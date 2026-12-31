import { lazy, Suspense, useState, useEffect, useCallback } from 'react'
import { useAuth } from './hooks/useAuth'
import { STLobby } from './components/game/STLobby'
import { PlayerLobby } from './components/game/PlayerLobby'
import { PublicBoardLauncher } from './components/game/shared/PublicBoardLauncher'
import { useGameStore } from './store/gameStore'
import { useGameData } from './hooks/useFirebaseSync'
import { ref, get, onValue, update } from 'firebase/database'
import { database } from './lib/firebase'
import {
  parseBoardRoomIdFromHash,
  parsePlayRoomIdFromHash,
  syncPlayRoomHash,
} from './lib/boardUrl'
import { cleanupExpiredRooms } from './lib/roomCleanup'

// Lazy load large components
const DayPhase = lazy(() => import('./components/game/DayPhase').then(m => ({ default: m.DayPhase })));
const NightPhase = lazy(() => import('./components/game/NightPhase').then(m => ({ default: m.NightPhase })));
const PublicBoard = lazy(() => import('./components/game/PublicBoard').then(m => ({ default: m.PublicBoard })));

const LoadingSpinner = () => (
  <div className="flex flex-col items-center justify-center py-20 gap-4 animate-fade-in">
    <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
    <p className="text-primary font-medium tracking-wide animate-pulse uppercase tracking-widest text-xs">Loading Phase...</p>
  </div>
);

/**
 * 공용 보드 전용 경로(#/board/방코드) 래퍼입니다.
 * 기존 ST/플레이어 세션(localStorage, Zustand)과 완전히 분리되어 동작합니다.
 */
function PublicBoardRoute({ roomId }: { roomId: string }) {
  const { user, loading, error } = useAuth();

  return (
    <Suspense
      fallback={
        <div className="public-board-viewport">
          <div className="public-board-stage bg-card rounded-2xl border border-border shadow-card flex items-center justify-center">
            <LoadingSpinner />
          </div>
        </div>
      }
    >
      <PublicBoard roomId={roomId} authReady={!loading && Boolean(user)} authError={error} />
    </Suspense>
  );
}

interface MainGameAppProps {
  inviteRoomId: string | null;
  onSyncPlayHash: (roomId: string | null) => void;
}

function MainGameApp({ inviteRoomId, onSyncPlayHash }: MainGameAppProps) {
  const { user, loading, error: authError } = useAuth()
  const { roomId, roomState, role, setRole, setRoomId, setRoomState } = useGameStore()

  // 기존 플레이어 세션과 다른 방 초대 링크(#/play/방코드)로 접속한 경우 새 방 입장 화면으로 전환
  const isSwitchingInvitedRoom = Boolean(
    inviteRoomId && role === 'player' && roomId && roomId !== inviteRoomId
  );

  const { error: syncError, resetRoom } = useGameData(isSwitchingInvitedRoom ? null : roomId)
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [stPassword, setStPassword] = useState('');
  const [showSTLogin, setShowSTLogin] = useState(false);

  // Pre-warm Firebase database connection
  useEffect(() => {
    const connectedRef = ref(database, ".info/connected");
    const unsubscribe = onValue(connectedRef, () => {
      // Just attaching this listener keeps the WebSocket connection alive 
      // so that `get()` calls later are instant.
    });
    return () => unsubscribe();
  }, []);

  // 인증 완료 후 로비 진입 시 12시간 스로틀로 7일 경과 방을 자동 정리
  useEffect(() => {
    if (!user || roomId) return;
    void cleanupExpiredRooms();
  }, [user, roomId]);

  // 다른 방의 초대 링크로 접속한 플레이어는 이전 방 로컬 세션을 정리해 즉시 합류 가능하게 함
  useEffect(() => {
    if (isSwitchingInvitedRoom) {
      setRole(null);
      setRoomId(null);
      setRoomState(null);
    }
  }, [isSwitchingInvitedRoom, setRole, setRoomId, setRoomState]);

  // 방에 입장·생성·재접속한 상태라면 주소 해시를 #/play/방코드로 유지
  useEffect(() => {
    if (!roomId || !role || isSwitchingInvitedRoom) return;
    if (inviteRoomId !== roomId) {
      onSyncPlayHash(roomId);
    }
  }, [roomId, role, inviteRoomId, isSwitchingInvitedRoom, onSyncPlayHash]);

  const resetSession = () => {
    setRole(null);
    setRoomId(null);
    setRoomState(null);
    setShowSTLogin(false);
    setStPassword('');
    onSyncPlayHash(null);
  };

  const handleGlobalReset = async () => {
    if (window.confirm("주의: 방의 모든 기록이 삭제되며 모든 플레이어가 튕겨나갑니다. 정말 초기화하시겠습니까?")) {
       await resetRoom();
       resetSession();
    }
  };

  const handleReturnToLobby = async () => {
    if (!roomId || !roomState) return;
    if (window.confirm("게임을 종료하고 현재 인원들과 함께 대기실(로비)로 돌아가시겠습니까?")) {
      const updates: Record<string, unknown> = {};
      const pubClone = structuredClone(roomState);
      
      pubClone.status = 'lobby';
      pubClone.dayNumber = 1;
      pubClone.highestVotes = 0;
      pubClone.executionTargetUid = null;
      pubClone.lastExecutedUid = null;
      pubClone.nominationHistory = [];
      pubClone.nominations = null;
      pubClone.usedNominators = [];
      pubClone.usedTargets = [];
      pubClone.winner = undefined;
      pubClone.winReason = undefined;
      pubClone.winningPlayers = undefined;
      pubClone.events = undefined;
      pubClone.hasSlayerShotFired = false;
      pubClone.publicLogs = [];

      Object.values(pubClone.players).forEach((p) => {
        p.isDead = false;
        p.hasGhostVote = false;
        p.seatIndex = -1;
      });

      updates[`public/rooms/${roomId}`] = pubClone;
      updates[`secret/rooms/${roomId}`] = {
        stUid: roomState.stUid || user?.uid,
        players: {},
        nightActions: {},
        nightResults: {}
      }; 
      
      await update(ref(database), updates);
    }
  };

  const handleSTLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!stPassword) return;

    setIsAuthenticating(true);
    try {
      const authRef = ref(database, `admin_auth/${stPassword}`);
      const snapshot = await get(authRef);
      
      const val = snapshot.val();
      // 지원: boolean true 또는 문자열 "true"
      if (snapshot.exists() && (val === true || val === "true")) {
        setRole('st');
      } else {
        alert("암호가 일치하지 않거나 권한이 없습니다.");
      }
    } catch (e) {
      console.error(e);
      alert("인증에 실패했습니다. Firebase 규칙을 확인하세요.");
    } finally {
      setIsAuthenticating(false);
    }
  };

  // Game Phases
  const isDayPhase = roomState?.status === 'day' || roomState?.status === 'voting';
  const isNightPhase = roomState?.status === 'night';
  const gameStarted = roomState && roomState.status !== 'lobby' && roomState.status !== 'setup';

  return (
    <div className="min-h-screen bg-background flex flex-col items-center">
      <div className="flex-1 w-full flex items-start justify-center p-4 sm:p-8 animate-fade-in max-w-7xl mx-auto">
        <div className="bg-card p-6 sm:p-8 rounded-2xl shadow-card w-full flex flex-col items-center border border-border backdrop-blur-sm relative overflow-hidden">
          {!gameStarted && (
            <h1 className="text-2xl sm:text-3xl font-black text-transparent bg-clip-text bg-gradient-to-br from-sky-400 to-sky-600 mb-8 text-center tracking-tighter drop-shadow-sm uppercase">
              Blood on the Clocktower
            </h1>
          )}
          
          <div className="text-foreground mb-6 text-center w-full flex flex-col items-center">
            {loading && (
              <div className="flex flex-col items-center justify-center py-10 gap-3">
                 <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
                 <p className="text-xs font-bold text-muted-foreground uppercase tracking-widest">본인 인증 확인 중...</p>
              </div>
            )}

            {(authError || syncError) && (
              <div className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-xl mb-4 shadow-inner">
                <p className="text-rose-500 text-xs font-bold uppercase tracking-tight mb-2">동기화 연결 끊김</p>
                <p className="text-sm text-muted-foreground mb-4">{authError?.message || syncError?.message}</p>
                <button onClick={resetSession} className="text-xs font-black text-rose-400 uppercase tracking-widest border border-rose-500/30 px-3 py-1.5 rounded-lg hover:bg-rose-500/10 transition-all">세션 강제 초기화</button>
              </div>
            )}
            
            {user && role && roomId && !roomState && (
               <div className="flex flex-col items-center justify-center py-20 gap-4 animate-fade-in">
                  <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
                  <p className="text-primary font-medium tracking-wide animate-pulse">마도서 기록 복구 중...</p>
                  <button onClick={resetSession} className="text-sm text-muted-foreground underline mt-6 hover:text-white transition-colors uppercase tracking-widest text-xs font-black">기록 삭제하고 처음으로</button>
               </div>
            )}

            {user && !role && !roomId && (
              <div className="flex flex-col items-center gap-8 mt-2 w-full animate-fade-in">
                <div className="space-y-4 w-full flex flex-col items-center">
                  <PlayerLobby
                    key={inviteRoomId ?? 'manual'}
                    initialRoomCode={inviteRoomId}
                    onJoinedRoom={onSyncPlayHash}
                  />
                </div>

                <div className="pt-6 border-t border-border w-full">
                  {!showSTLogin ? (
                    <button 
                      onClick={() => setShowSTLogin(true)}
                      className="text-muted-foreground hover:text-amber-500/80 text-xs font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2 mx-auto"
                    >
                      <span className="opacity-50">스토리텔러 관리자 모드</span>
                    </button>
                  ) : (
                    <form onSubmit={handleSTLogin} className="flex flex-col gap-3 animate-fade-in max-w-[240px] mx-auto">
                      <div className="relative">
                        <input 
                          type="password"
                          value={stPassword}
                          onChange={(e) => setStPassword(e.target.value)}
                          placeholder="스토리텔러 암호 입력"
                          autoFocus
                          className="w-full bg-background border border-border text-foreground rounded-lg py-2 px-3 text-xs outline-none focus:border-amber-500/50 transition-all text-center tracking-widest"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button 
                          type="button"
                          onClick={() => setShowSTLogin(false)}
                          className="flex-1 text-xs font-black uppercase text-muted-foreground hover:text-foreground transition-colors"
                        >
                          취소
                        </button>
                        <button 
                          type="submit"
                          disabled={isAuthenticating || !stPassword}
                          className="flex-1 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-black text-xs font-black uppercase py-2 rounded-md transition-all shadow-lg shadow-amber-950/20"
                        >
                          {isAuthenticating ? '확인 중...' : '접속'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            )}

            {user && role === 'st' && (!roomState?.status || roomState?.status === 'lobby' || roomState?.status === 'setup') && <STLobby />}
            {user && role === 'player' && roomState && (roomState?.status === 'lobby' || roomState?.status === 'setup') && <PlayerLobby />}
            
            <Suspense fallback={<LoadingSpinner />}>
              <div className="w-full flex flex-col items-center">
                 {user && role && isDayPhase && <DayPhase isST={role === 'st'} />}
                 {user && role && isNightPhase && <NightPhase isST={role === 'st'} />}
              </div>
            </Suspense>
          </div>
          
          {role && (!roomState || roomState.status === 'lobby' || roomState.status === 'setup') && (
            <button 
              onClick={resetSession}
              className="mt-6 text-muted-foreground text-xs font-black uppercase tracking-widest hover:text-foreground transition-colors flex items-center gap-1.5"
            >
              <span>←</span> 역할 변경
            </button>
          )}
        </div>
      </div>

      {/* Victory Screen Modal (Escaped from overflow-hidden) */}
      {roomState?.status === 'end' && (
        <div className="fixed inset-0 z-[100] bg-background backdrop-blur-md overflow-y-auto flex p-4 animate-fade-in">
           <div className={`m-auto bg-card border-2 p-8 sm:p-10 rounded-[2.5rem] shadow-card text-center max-w-sm w-full space-y-8 relative overflow-hidden ${roomState.winner === 'good' ? "border-primary/50 shadow-sky-500/20" : "border-rose-600/50 shadow-rose-600/20"}`}>
              
              <div className="flex flex-col items-center justify-center space-y-3">
                 <h2 className={`text-4xl sm:text-4xl font-black uppercase tracking-tighter italic leading-none ${roomState.winner === 'good' ? "text-primary" : "text-rose-500"}`}>
                   {roomState.winner === 'good' ? '선의 승리' : '악의 승리'}
                 </h2>
                 <p className="text-muted-foreground text-xs font-black uppercase tracking-[0.3em]">게임 종료</p>
              </div>

              <div className="py-8 bg-background rounded-[2rem] border border-border shadow-inner px-5">
                 <p className="text-sm text-foreground font-medium leading-relaxed break-keep-all mb-4">
                    {roomState.winner === 'good' 
                      ? "악마가 처단되었습니다. 마을에 평화가 찾아왔습니다." 
                      : "그림자가 마을을 삼켰습니다. 악의 진영이 승리했습니다."}
                 </p>
                 {roomState.winningPlayers && roomState.winningPlayers.length > 0 && (
                    <div className="mt-4 pt-4 border-t border-border">
                       <h3 className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-3">승리한 플레이어 명단</h3>
                       <div className="flex flex-wrap gap-2 justify-center">
                          {roomState.winningPlayers.map(p => (
                             <span key={p.name} className={`text-xs font-bold px-2 py-1 rounded-md border ${roomState.winner === 'good' ? 'bg-sky-950/30 text-primary border-primary/30' : 'bg-rose-950/30 text-rose-400 border-rose-500/30'}`}>
                                {p.name}
                             </span>
                          ))}
                       </div>
                    </div>
                 )}
              </div>

              <div className="flex flex-col gap-3 w-full">
                {role === 'st' ? (
                   <>
                     <button onClick={() => alert("현재 게임 기록이 마도서 데이터베이스에 안전하게 보존(저장)되었습니다.")} className="w-full py-4 rounded-xl font-black uppercase tracking-widest text-sm border-2 border-border text-foreground hover:bg-muted transition-all">게임 기록 보존</button>
                     <button onClick={handleReturnToLobby} className={`w-full py-5 rounded-2xl font-black uppercase tracking-widest text-lg shadow-card transition-all active:scale-95 ${roomState.winner === 'good' ? "bg-primary text-black hover:bg-sky-400" : "bg-rose-600 text-white hover:bg-rose-500"}`}>대기실 이동</button>
                   </>
                ) : (
                   <div className="w-full py-5 rounded-2xl font-black uppercase tracking-widest text-sm bg-card text-muted-foreground border border-border text-center animate-pulse">
                     스토리텔러가 다음 게임을 준비 중입니다...
                   </div>
                )}
              </div>
           </div>
        </div>
      )}

      {/* Admin Floating Controls: 공용 보드 열기 & 방 전체 초기화 */}
      {role === 'st' && roomId && (
        <div className="fixed bottom-4 right-4 flex items-center gap-2 z-[100]">
          {gameStarted && <PublicBoardLauncher roomId={roomId} variant="floating" />}
          <button 
            onClick={handleGlobalReset}
            className="bg-rose-950/40 hover:bg-rose-600 text-rose-500 hover:text-white border border-rose-500/30 px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-widest transition-all backdrop-blur cursor-pointer"
          >
            방 전체 초기화
          </button>
        </div>
      )}
    </div>
  )
}

function App() {
  const [hash, setHash] = useState<string>(() => window.location.hash);

  // URL 해시(#/board/방코드, #/play/방코드) 변경을 실시간으로 감지합니다.
  useEffect(() => {
    const syncHash = () => {
      setHash(window.location.hash);
    };
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, []);

  const handleSyncPlayHash = useCallback((targetRoomId: string | null) => {
    const nextHash = syncPlayRoomHash(targetRoomId);
    setHash(nextHash);
  }, []);

  const boardRoomId = parseBoardRoomIdFromHash(hash);
  const playRoomId = parsePlayRoomIdFromHash(hash);

  if (boardRoomId) {
    return <PublicBoardRoute roomId={boardRoomId} />;
  }

  return <MainGameApp inviteRoomId={playRoomId} onSyncPlayHash={handleSyncPlayHash} />;
}

export default App
