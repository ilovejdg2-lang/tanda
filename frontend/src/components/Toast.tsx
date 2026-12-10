import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, ExternalLink, LoaderCircle, XCircle } from "lucide-react";
import { config } from "../config";

type ToastKind = "pending" | "success" | "error";

type ToastItem = {
  id: number;
  kind: ToastKind;
  title: string;
  detail?: string;
  hash?: string;
  href?: string;
  linkLabel?: string;
};

type ToastContextValue = {
  push: (toast: Omit<ToastItem, "id">) => number;
  update: (id: number, toast: Partial<ToastItem>) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const push = useCallback((toast: Omit<ToastItem, "id">) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setItems((current) => [...current, { ...toast, id }]);
    if (toast.kind !== "pending") {
      window.setTimeout(() => {
        setItems((current) => current.filter((item) => item.id !== id));
      }, 7000);
    }
    return id;
  }, []);

  const update = useCallback((id: number, toast: Partial<ToastItem>) => {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, ...toast } : item)),
    );
    if (toast.kind && toast.kind !== "pending") {
      window.setTimeout(() => {
        setItems((current) => current.filter((item) => item.id !== id));
      }, 8000);
    }
  }, []);

  const value = useMemo(() => ({ push, update }), [push, update]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[min(100%-2rem,22rem)] flex-col gap-2">
        <AnimatePresence>
          {items.map((item) => (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              className="card pointer-events-auto p-3 shadow-lg"
              role="status"
            >
              <div className="flex items-start gap-2">
                {item.kind === "pending" ? (
                  <LoaderCircle className="mt-0.5 h-4 w-4 animate-spin text-info" aria-hidden />
                ) : item.kind === "success" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 text-primary" aria-hidden />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 text-danger" aria-hidden />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-medium">{item.title}</p>
                  {item.detail ? <p className="mt-1 text-xs text-muted">{item.detail}</p> : null}
                  {item.hash ? (
                    <a
                      className="mt-1 inline-flex items-center gap-1 text-xs text-info underline-offset-2 hover:underline"
                      href={config.explorerTx(item.hash)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Ver en Stellar Expert
                      <ExternalLink className="h-3 w-3" aria-hidden />
                    </a>
                  ) : null}
                  {item.href ? (
                    <a
                      className="mt-1 inline-flex items-center gap-1 text-xs text-info underline-offset-2 hover:underline"
                      href={item.href}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {item.linkLabel || "Abrir enlace"}
                      <ExternalLink className="h-3 w-3" aria-hidden />
                    </a>
                  ) : null}
                </div>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("ToastProvider missing");
  return ctx;
}
