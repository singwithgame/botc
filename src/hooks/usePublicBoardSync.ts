import { useEffect, useState, useRef } from 'react';
import { ref, onValue } from 'firebase/database';
import { database } from '../lib/firebase';
import type { PublicRoomState } from '../types/game';

interface PublicBoardSyncResult {
  roomState: PublicRoomState | null;
  loading: boolean;
  exists: boolean;
  connected: boolean;
  error: Error | null;
}

interface SyncSnapshotState {
  roomId: string | null;
  roomState: PublicRoomState | null;
  exists: boolean;
  error: Error | null;
}

/**
 * 공용 보드 전용 읽기 전용(Read-only) Firebase 실시간 구독 훅입니다.
 * - 오직 `public/rooms/${roomId}` 경로만 구독합니다.
 * - `secret/rooms` 경로에는 절대 접근하지 않습니다.
 * - `useGameStore` / `localStorage`를 건드리지 않아 ST·플레이어 세션과 완전히 격리됩니다.
 */
export function usePublicBoardSync(roomId: string | null, authReady: boolean): PublicBoardSyncResult {
  const [snapshotState, setSnapshotState] = useState<SyncSnapshotState>({
    roomId: null,
    roomState: null,
    exists: false,
    error: null,
  });
  const [connected, setConnected] = useState<boolean>(true);
  const lastSnapshotRef = useRef<string>('');

  // Firebase WebSocket 실시간 연결 상태 모니터링
  useEffect(() => {
    const connectedRef = ref(database, '.info/connected');
    const unsubscribe = onValue(connectedRef, (snap) => {
      setConnected(Boolean(snap.val()));
    });
    return () => unsubscribe();
  }, []);

  // 공개 방 데이터(`public/rooms/${roomId}`) 실시간 구독
  useEffect(() => {
    if (!roomId || !authReady) {
      return;
    }

    lastSnapshotRef.current = '';

    const publicRoomRef = ref(database, `public/rooms/${roomId}`);
    const unsubscribe = onValue(
      publicRoomRef,
      (snapshot) => {
        const data = snapshot.val() as PublicRoomState | null;
        if (!data) {
          lastSnapshotRef.current = '';
          setSnapshotState({ roomId, roomState: null, exists: false, error: null });
          return;
        }

        const serialized = JSON.stringify(data);
        if (serialized !== lastSnapshotRef.current) {
          lastSnapshotRef.current = serialized;
          setSnapshotState({ roomId, roomState: data, exists: true, error: null });
        }
      },
      (err) => {
        setSnapshotState({ roomId, roomState: null, exists: false, error: err });
      }
    );

    return () => unsubscribe();
  }, [roomId, authReady]);

  const isSyncedForCurrentRoom = Boolean(roomId && authReady && snapshotState.roomId === roomId);

  return {
    roomState: isSyncedForCurrentRoom ? snapshotState.roomState : null,
    loading: Boolean(roomId && authReady && !isSyncedForCurrentRoom),
    exists: isSyncedForCurrentRoom ? snapshotState.exists : false,
    connected,
    error: isSyncedForCurrentRoom ? snapshotState.error : null,
  };
}
