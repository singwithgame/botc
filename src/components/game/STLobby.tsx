import { useEffect, useRef, useState } from 'react';
import { Check, Link2, UserPlus } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { updatePublicRoom } from '../../hooks/useFirebaseSync';
import { database } from '../../lib/firebase';
import { ref, serverTimestamp, set } from 'firebase/database';
import { useAuth } from '../../hooks/useAuth';
import { getPlayerInviteUrl } from '../../lib/boardUrl';
import { cleanupExpiredRooms } from '../../lib/roomCleanup';
import { Button } from '../ui/button';

import { GrimoireSetup } from './GrimoireSetup';
import { HistoryViewer } from './HistoryViewer';
import { PublicBoardLauncher } from './shared/PublicBoardLauncher';

export function STLobby() {
  const { user } = useAuth();
  const { roomId, setRoomId, roomState } = useGameStore();
  const [loading, setLoading] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // 로비 진입 시 12시간 스로틀로 7일 지난 오래된 게임 방을 백그라운드 정리합니다.
  useEffect(() => {
    if (!user) return;
    void cleanupExpiredRooms();
  }, [user]);

  if (showHistory) {
     return <HistoryViewer onClose={() => setShowHistory(false)} />;
  }

  if (roomState?.status === 'setup') {
    return <GrimoireSetup />;
  }

  const handleCreateRoom = async () => {
    if (!user) return;
    setLoading(true);
    // Generate a simple 6-digit room code
    const newRoomId = Math.floor(100000 + Math.random() * 900000).toString();
    
    try {
      // 공개 방 초기 상태 생성 (7일 TTL 자동 청소를 위해 서버 타임스탬프 기록)
      await set(ref(database, `public/rooms/${newRoomId}`), {
        stUid: user.uid,
        status: 'lobby',
        dayNumber: 0,
        players: {},
        createdAt: serverTimestamp(),
      });

      // Setup secret state
      await set(ref(database, `secret/rooms/${newRoomId}`), {
        stUid: user.uid,
        players: {},
        nightActions: {},
        nightResults: {},
      });

      setRoomId(newRoomId);
    } catch (error) {
      console.error('Failed to create room:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleStartGame = async () => {
    if (!roomId) return;
    // Transition to setup phase
    await updatePublicRoom(roomId, { status: 'setup' });
  };

  // 플레이어 원클릭 입장용 초대 링크(#/play/방코드)를 클립보드에 복사합니다.
  const handleCopyInviteLink = async () => {
    if (!roomId) return;
    const inviteUrl = getPlayerInviteUrl(roomId);
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setInviteCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setInviteCopied(false);
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      // 클립보드 권한이 막힌 환경에서는 프롬프트로 URL 제공
      window.prompt('플레이어 초대 링크를 복사하세요:', inviteUrl);
    }
  };

  if (!roomId) {
    return (
      <div className="flex flex-col items-center gap-6 animate-fade-in w-full">
        <h2 className="text-xl font-bold text-foreground">스토리텔러 모드</h2>
        <Button
          onClick={handleCreateRoom}
          disabled={loading || !user}
          isLoading={loading}
          variant="default"
          size="lg"
          className="w-full bg-amber-500 hover:bg-amber-400 text-black shadow-[0_0_15px_rgba(245,158,11,0.2)]"
        >
          새로운 방 생성하기
        </Button>
        <Button
          onClick={() => setShowHistory(true)}
          variant="secondary"
          size="lg"
          className="w-full text-muted-foreground"
        >
          과거 기록 열람
        </Button>
      </div>
    );
  }

  // Room created, showing lobby
  const players = roomState?.players || {};
  const playerCount = Object.keys(players).length;

  return (
    <div className="flex flex-col gap-6 w-full max-w-md animate-fade-in">
      <div className="bg-background p-6 rounded-xl border border-border text-center relative overflow-hidden">
        <div className="absolute -top-10 -right-10 w-32 h-32 bg-primary/10 rounded-full blur-3xl pointer-events-none"></div>
        <p className="text-sm text-muted-foreground mb-2 relative z-10">참여 코드</p>
        <h1 className="text-4xl sm:text-4xl font-mono tracking-widest text-primary font-bold relative z-10 drop-shadow-[0_0_8px_rgba(14,165,233,0.3)]">{roomId}</h1>
      </div>

      {/* 플레이어 원클릭 초대 링크 복사 & 공용 보드 실행 카드 */}
      <div className="flex flex-col gap-3">
        <div className="bg-card rounded-xl p-3.5 border border-border flex flex-col gap-2.5 w-full text-left">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-brand-tint border border-primary/20 flex items-center justify-center shrink-0">
              <UserPlus className="w-4 h-4 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-foreground truncate">플레이어 초대 링크</p>
              <p className="text-[11px] text-muted-foreground truncate">
                링크로 접속하면 방 코드가 자동 입력됩니다
              </p>
            </div>
          </div>

          <Button
            type="button"
            onClick={handleCopyInviteLink}
            variant="secondary"
            size="sm"
            className="w-full rounded-lg text-xs font-bold border border-border hover:border-primary/40"
          >
            {inviteCopied ? (
              <>
                <Check className="w-3.5 h-3.5 text-success" />
                초대 링크 복사됨
              </>
            ) : (
              <>
                <Link2 className="w-3.5 h-3.5 text-primary" />
                플레이어 초대 링크 복사
              </>
            )}
          </Button>
        </div>

        {/* 어드민(ST) 대기실에서 한 번의 클릭으로 공용 보드를 새 창으로 실행 */}
        <PublicBoardLauncher roomId={roomId} variant="card" />
      </div>

      <div className="bg-card rounded-xl p-4 border border-border backdrop-blur">
        <div className="flex justify-between items-center mb-4 border-b border-border pb-2">
          <h3 className="text-foreground font-medium">참가자 목록</h3>
          <span className="bg-background text-primary border border-primary/20 text-xs px-3 py-1 rounded-full font-medium">
            {playerCount}명 대기 중
          </span>
        </div>
        
        <ul className="space-y-2 pr-1">
          {Object.entries(players).map(([uid, player]) => (
            <li key={uid} className="bg-background p-3 rounded-lg text-foreground flex items-center justify-between animate-fade-in border border-border">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center text-xs font-bold text-muted-foreground">
                  {player.name.charAt(0).toUpperCase()}
                </div>
                <span className="font-medium">{player.name}</span>
              </div>
            </li>
          ))}
          {playerCount === 0 && (
            <div className="text-center py-8">
              <p className="text-muted-foreground text-sm animate-pulse">플레이어를 기다리는 중입니다...</p>
            </div>
          )}
        </ul>
      </div>

      <Button
        onClick={handleStartGame}
        disabled={playerCount < 5}
        variant="default"
        size="lg"
        className="w-full"
      >
        마도서 세팅 시작 (최소 5명 권장)
      </Button>
    </div>
  );
}
