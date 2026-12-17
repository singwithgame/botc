import { useEffect, useState, useRef } from 'react';
import { ref, onValue, update, set } from 'firebase/database';
import { database } from '../lib/firebase';
import { useGameStore } from '../store/gameStore';
import type { PublicRoomState, SecretRoomState, SecretPlayer, NightAction } from '../types/game';

/**
 * 실시간 구독 없이 공개 방 데이터만 업데이트하는 헬퍼입니다.
 * 중복 onValue 리스너 등록을 방지하기 위해 쓰기 전용 컴포넌트에서 사용합니다.
 */
export async function updatePublicRoom(roomId: string | null, updates: Partial<PublicRoomState>) {
  if (!roomId) return;
  const roomRef = ref(database, `public/rooms/${roomId}`);
  await update(roomRef, updates);
}

/**
 * 실시간 구독 없이 비밀 방 데이터만 업데이트하는 헬퍼입니다.
 */
export async function updateSecretRoom(roomId: string | null, updates: Partial<SecretRoomState>) {
  if (!roomId) return;
  const secretRef = ref(database, `secret/rooms/${roomId}`);
  await update(secretRef, updates);
}

/**
 * 방의 공개/비밀 데이터를 완전히 초기화합니다.
 */
export async function resetRoomData(roomId: string | null) {
  if (!roomId) return;
  const publicRef = ref(database, `public/rooms/${roomId}`);
  const secretRef = ref(database, `secret/rooms/${roomId}`);
  await set(publicRef, null);
  await set(secretRef, null);
}

// 공개 방 데이터 실시간 구독 훅 (App 최상위에서 1회만 호출)
export function useGameData(roomId: string | null) {
  const setRoomState = useGameStore((state) => state.setRoomState);
  const [error, setError] = useState<Error | null>(null);
  const lastDataRef = useRef<string>('');

  useEffect(() => {
    if (!roomId) return;
    lastDataRef.current = '';

    const roomRef = ref(database, `public/rooms/${roomId}`);
    const unsubscribe = onValue(
      roomRef,
      (snapshot) => {
        const data = snapshot.val() as PublicRoomState | null;
        if (data) {
          const stringified = JSON.stringify(data);
          if (stringified !== lastDataRef.current) {
            lastDataRef.current = stringified;
            setRoomState(data);
          }
        }
      },
      (err) => {
        setError(err);
      }
    );

    return () => unsubscribe();
  }, [roomId, setRoomState]);

  const updatePublicState = (updates: Partial<PublicRoomState>) => updatePublicRoom(roomId, updates);
  const resetRoom = () => resetRoomData(roomId);

  return { error, updatePublicState, resetRoom };
}

// ST 및 스파이 전용 비밀 방 데이터 구독 훅
export function useSecretData(roomId: string | null, enabled: boolean) {
  const [state, setState] = useState<{
    key: string | null;
    data: SecretRoomState | null;
    error: Error | null;
  }>({ key: null, data: null, error: null });
  const lastDataRef = useRef<string>('');
  const activeKey = roomId && enabled ? roomId : null;

  useEffect(() => {
    if (!activeKey) {
      lastDataRef.current = '';
      return;
    }

    const secretRef = ref(database, `secret/rooms/${activeKey}`);
    const unsubscribe = onValue(
      secretRef,
      (snapshot) => {
        const data = snapshot.val() as SecretRoomState | null;
        if (data) {
          const stringified = JSON.stringify(data);
          if (stringified !== lastDataRef.current) {
            lastDataRef.current = stringified;
            setState({ key: activeKey, data, error: null });
          }
        }
      },
      (err) => {
        setState((prev) => ({ ...prev, key: activeKey, error: err }));
      }
    );

    return () => unsubscribe();
  }, [activeKey]);

  const secretState = activeKey && state.key === activeKey ? state.data : null;
  const error = activeKey && state.key === activeKey ? state.error : null;

  const updateSecretState = async (updates: Partial<SecretRoomState>) => {
    if (!activeKey) return;
    await updateSecretRoom(activeKey, updates);
  };

  return { secretState, error, updateSecretState };
}

// 개별 플레이어 본인 비밀 데이터 구독 훅
export function usePlayerSecretData(roomId: string | null, uid: string | null) {
  const [state, setState] = useState<{
    key: string | null;
    data: SecretPlayer | null;
    error: Error | null;
  }>({ key: null, data: null, error: null });
  const lastPlayerRef = useRef<string>('');
  const activeKey = roomId && uid ? `${roomId}:${uid}` : null;

  useEffect(() => {
    if (!roomId || !uid || !activeKey) {
      lastPlayerRef.current = '';
      return;
    }

    const playerRef = ref(database, `secret/rooms/${roomId}/players/${uid}`);
    const unsubscribePlayer = onValue(
      playerRef,
      (snapshot) => {
        const data = snapshot.val() as SecretPlayer | null;
        const stringified = JSON.stringify(data);
        if (stringified !== lastPlayerRef.current) {
          lastPlayerRef.current = stringified;
          setState({ key: activeKey, data, error: null });
        }
      },
      (err) => setState((prev) => ({ ...prev, key: activeKey, error: err }))
    );

    return () => {
      unsubscribePlayer();
    };
  }, [roomId, uid, activeKey]);

  const playerSecret = activeKey && state.key === activeKey ? state.data : null;
  const error = activeKey && state.key === activeKey ? state.error : null;

  const submitNightAction = async (action: NightAction) => {
    if (!roomId || !uid) return;
    const actionRef = ref(database, `secret/rooms/${roomId}/nightActions/${uid}`);
    await set(actionRef, action);
  };

  return { playerSecret, error, submitNightAction };
}
