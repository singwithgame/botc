import { useEffect } from 'react';
import { create } from 'zustand';
import { onAuthStateChanged } from 'firebase/auth';
import type { User } from 'firebase/auth';
import { auth, loginAnonymously } from '../lib/firebase';

interface AuthState {
  user: User | null;
  loading: boolean;
  error: Error | null;
}

const useAuthStore = create<AuthState>(() => ({
  user: null,
  loading: true,
  error: null,
}));

// 앱 전체에서 onAuthStateChanged 리스너가 단 1회만 등록되도록 보장합니다.
let authListenerInitialized = false;

function initAuthListenerOnce() {
  if (authListenerInitialized) return;
  authListenerInitialized = true;

  onAuthStateChanged(auth, (currentUser) => {
    if (currentUser) {
      useAuthStore.setState({ user: currentUser, loading: false, error: null });
    } else {
      loginAnonymously()
        .then((newUser) => {
          useAuthStore.setState({ user: newUser, loading: false, error: null });
        })
        .catch((err: unknown) => {
          const error = err instanceof Error ? err : new Error('Anonymous login failed');
          useAuthStore.setState({ error, loading: false });
        });
    }
  });
}

export function useAuth() {
  const user = useAuthStore((state) => state.user);
  const loading = useAuthStore((state) => state.loading);
  const error = useAuthStore((state) => state.error);

  useEffect(() => {
    initAuthListenerOnce();
  }, []);

  return { user, loading, error };
}
