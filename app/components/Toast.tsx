"use client";

import {
  createContext,
  useCallback,
  useContext,
  type ReactNode,
} from "react";
import { toast as sonnerToast } from "sonner";
import { Toaster } from "./ui/sonner";

type ToastKind = "info" | "success" | "error";
type ToastFn = (text: string, kind?: ToastKind) => void;

const ToastContext = createContext<ToastFn>(() => {});

export function useToast(): ToastFn {
  return useContext(ToastContext);
}

export default function ToastProvider({ children }: { children: ReactNode }) {
  const push = useCallback<ToastFn>((text, kind = "info") => {
    if (kind === "success") sonnerToast.success(text);
    else if (kind === "error") sonnerToast.error(text);
    else sonnerToast(text);
  }, []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <Toaster theme="dark" position="bottom-right" richColors closeButton />
    </ToastContext.Provider>
  );
}
