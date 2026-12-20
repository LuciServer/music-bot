"use client";

import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";

type ToastKind = "info" | "success" | "error";
type ToastFn = (text: string, kind?: ToastKind) => void;

interface ToastItem {
  id: number;
  text: string;
  kind: ToastKind;
}

const ToastContext = createContext<ToastFn>(() => {});

export function useToast(): ToastFn {
  return useContext(ToastContext);
}

export default function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(0);

  const push = useCallback<ToastFn>((text, kind = "info") => {
    const id = ++nextId.current;
    setToasts((items) => [...items, { id, text, kind }]);
    setTimeout(() => {
      setToasts((items) => items.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div
        className="fixed right-5 bottom-5 z-50 flex w-[min(360px,calc(100vw-40px))] flex-col gap-2"
        role="status"
        aria-live="polite"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`animate-toast-in rounded-xl border-l-4 bg-ink px-3.5 py-3 text-sm break-words text-paper shadow-[0_16px_40px_rgba(5,8,60,0.45)] ${
              toast.kind === "success"
                ? "border-l-lemon"
                : toast.kind === "error"
                  ? "border-l-red-400"
                  : "border-l-paper"
            }`}
          >
            {toast.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
