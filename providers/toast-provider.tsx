'use client';

import { createContext, useCallback, type ReactNode } from 'react';
import { toast as sonnerToast } from 'sonner';
import { Toaster } from '@/components/ui/sonner';

export type ToastKind = 'info' | 'success' | 'error';
export type ToastFn = (text: string, kind?: ToastKind) => void;

export const ToastContext = createContext<ToastFn>(() => {});

const ToastProvider = ({ children }: { children: ReactNode }) => {
  const push = useCallback<ToastFn>((text, kind = 'info') => {
    if (kind === 'success') sonnerToast.success(text);
    else if (kind === 'error') sonnerToast.error(text);
    else sonnerToast(text);
  }, []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <Toaster theme='dark' position='bottom-right' richColors closeButton />
    </ToastContext.Provider>
  );
};

export default ToastProvider;
