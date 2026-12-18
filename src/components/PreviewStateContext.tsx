'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { Toast, type ToastItem } from '@/components/Toast';

export type PreviewState =
  | 'default'
  | 'loading'
  | 'empty'
  | 'offline'
  | 'fully_paid'
  | 'error_quote_expired'
  | 'error_insufficient_usdc'
  | 'error_kyc_pending'
  | 'error_payment_failed'
  | 'error_qr_unsupported';

interface PreviewStateContextValue {
  previewState: PreviewState;
  setPreviewState: (next: PreviewState) => void;
  showToast: (message: string, tone?: 'success' | 'info') => void;
}

const PreviewStateContext = createContext<PreviewStateContextValue | null>(null);

export function PreviewStateProvider({ children }: { children: ReactNode }) {
  const [previewState, setPreviewState] = useState<PreviewState>('default');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((message: string, tone: 'success' | 'info' = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  }, []);

  const value = useMemo(
    () => ({ previewState, setPreviewState, showToast }),
    [previewState, showToast],
  );

  return (
    <PreviewStateContext.Provider value={value}>
      {children}
      <Toast toasts={toasts} onDismiss={dismissToast} />
    </PreviewStateContext.Provider>
  );
}

export function usePreviewState() {
  const ctx = useContext(PreviewStateContext);
  if (!ctx) {
    throw new Error('usePreviewState must be used within PreviewStateProvider');
  }
  return ctx;
}
