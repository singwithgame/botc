import { useState } from 'react';
import { useGameStore } from '../../store/gameStore';
import { database } from '../../lib/firebase';
import { ref, update, get } from 'firebase/database';
import { useAuth } from '../../hooks/useAuth';
import { Button } from '../ui/button';
import { PublicBoardLauncher } from './shared/PublicBoardLauncher';

interface PlayerLobbyProps {
  /** 초대 링크(#/play/방코드)로 접속했을 때 미리 채워질 방 코드 */
  initialRoomCode?: string | null;
  /** 방 입장 성공 시 URL 해시를 #/play/방코드로 맞추기 위한 콜백 */
  onJoinedRoom?: (roomCode: string) => void;
}

export function PlayerLobby({ initialRoomCode, onJoinedRoom }: PlayerLobbyProps = {}) {
  const { user } = useAuth();
  const { roomId, setRoomId, setRole, roomState } = useGameStore();

  const normalizedInitialCode = initialRoomCode?.trim() ?? '';
  const [inputCode, setInputCode] = useState(normalizedInitialCode);
  const [inputName, setInputName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = inputCode.trim();
    const cleanName = inputName.trim();
    if (!user || !cleanCode || !cleanName) return;
    
    setLoading(true);
    setError('');

    try {
      // Check if room exists
      const roomRef = ref(database, `public/rooms/${cleanCode}`);
      const snapshot = await get(roomRef);
      
      if (!snapshot.exists()) {
        setError('존재하지 않는 방 코드입니다.');
        return;
      }

      const roomData = snapshot.val();
      const players = roomData.players || {};
      const isAlreadyInRoom = !!players[user.uid];

      if (roomData.status !== 'lobby' && !isAlreadyInRoom) {
         setError('이미 게임이 진행 중이거나 종료된 방입니다.');
         return;
      }

      // 최초 입장 시에만 초기 공개 상태 생성, 재입장 시에는 닉네임만 안전하게 갱신
      if (isAlreadyInRoom) {
        await update(ref(database, `public/rooms/${cleanCode}/players/${user.uid}`), {
          name: cleanName,
        });
      } else {
        await update(ref(database, `public/rooms/${cleanCode}/players/${user.uid}`), {
          uid: user.uid,
          name: cleanName,
          isDead: false,
          hasGhostVote: false,
          seatIndex: -1,
        });
      }

      // 입장 완료 시 주소 해시(#/play/방코드)와 역할·방 코드를 함께 반영
      onJoinedRoom?.(cleanCode);
      setRole('player');
      setRoomId(cleanCode);
    } catch (err: unknown) {
      console.error(err);
      setError('방 입장에 실패했습니다.');
    } finally {
      setLoading(false);
    }
  };

  if (!roomId) {
    return (
      <form onSubmit={handleJoin} className="flex flex-col gap-4 w-full max-w-sm">
        <h2 className="text-xl font-bold text-foreground text-center mb-4">플레이어 입장</h2>
        
        <div>
          <label className="block text-muted-foreground text-sm mb-1">방 코드</label>
          <input
            type="text"
            value={inputCode}
            onChange={(e) => setInputCode(e.target.value.trim())}
            className="w-full bg-background border border-border text-foreground rounded-lg p-3 outline-none focus:border-sky-400 transition-colors tracking-widest text-center text-lg"
            placeholder="6자리 숫자"
            maxLength={Math.max(6, normalizedInitialCode.length)}
            required
          />
          {normalizedInitialCode && inputCode === normalizedInitialCode && (
            <p className="text-xs text-primary mt-1.5 text-center">
              초대 링크로 방 코드가 자동 입력되었습니다. 닉네임만 입력해 입장하세요.
            </p>
          )}
        </div>

        <div>
          <label className="block text-muted-foreground text-sm mb-1">닉네임</label>
          <input
            type="text"
            value={inputName}
            onChange={(e) => setInputName(e.target.value)}
            autoFocus={Boolean(normalizedInitialCode)}
            className="w-full bg-background border border-border text-foreground rounded-lg p-3 outline-none focus:border-sky-400 transition-colors"
            placeholder="당신의 이름"
            maxLength={10}
            required
          />
        </div>

        {error && <p className="text-rose-500 text-sm text-center">{error}</p>}

        <Button
          type="submit"
          disabled={loading || !user || !inputCode.trim() || !inputName.trim()}
          isLoading={loading}
          variant="default"
          size="lg"
          className="w-full mt-2"
        >
          입장하기
        </Button>
      </form>
    );
  }

  // Already joined, waiting for ST
  return (
    <div className="flex flex-col items-center gap-6 w-full max-w-sm text-center">
      <div className="bg-background p-6 rounded-xl border border-border w-full shadow-lg">
        <h2 className="text-xl font-bold text-foreground mb-2">로비 대기 중</h2>
        <p className="text-muted-foreground text-sm mb-6">
          스토리텔러가 마도서를 세팅하고 있습니다.<br/>
          잠시만 기다려주세요.
        </p>
        
        <div className="inline-block border border-sky-400/50 text-primary rounded-full px-4 py-1.5 text-sm bg-sky-400/10 font-mono">
          방 코드: {roomId}
        </div>
      </div>

      {/* 대기실에서도 필요 시 공용 보드를 새 창으로 실행 가능 (선택 사항) */}
      <PublicBoardLauncher roomId={roomId} variant="card" />
      
      {roomState?.status === 'setup' && (
        <div className="text-amber-400 animate-pulse font-medium bg-amber-400/10 px-4 py-2 rounded-full border border-amber-400/20">
          스토리텔러가 역할 배정을 시작했습니다!
        </div>
      )}
    </div>
  );
}
