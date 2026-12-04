"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

type ToastVariant = "success" | "error";

type ToastItem = {
  id: number;
  message: string;
  variant: ToastVariant;
};

type ToastApi = {
  success: (message: string) => void;
  error: (message: string) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const push = useCallback(
    (message: string, variant: ToastVariant) => {
      const text = message.trim();
      if (!text) {
        return;
      }

      const id = ++seq.current;
      setItems((current) => [...current.slice(-4), { id, message: text, variant }]);
      window.setTimeout(() => dismiss(id), 2800);
    },
    [dismiss],
  );

  const value: ToastApi = {
    success: (message) => push(message, "success"),
    error: (message) => push(message, "error"),
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 left-1/2 z-[200] flex w-[min(100%,22rem)] -translate-x-1/2 flex-col gap-2 px-4 sm:left-auto sm:right-5 sm:translate-x-0"
      >
        {items.map((item) => (
          <p
            key={item.id}
            role="status"
            className={`pointer-events-auto rounded-xl px-4 py-3 text-center text-sm font-medium shadow-[0_8px_28px_rgba(15,23,42,0.18)] ${
              item.variant === "success" ? "bg-slate-900 text-white" : "border border-red-200 bg-red-50 text-red-800"
            }`}
          >
            {item.message}
          </p>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const value = useContext(ToastContext);

  if (!value) {
    return {
      success: () => {},
      error: () => {},
    };
  }

  return value;
}