import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Info, XCircle } from "lucide-react";
import { ApiError, get, post } from "@/lib/api";
import type { User } from "@/lib/types";

/* ---------- Auth ---------- */

interface AuthValue {
  user: User | null;
  loading: boolean;
  setUser: (user: User | null) => void;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const res = await get<{ user: User }>("/auth/me");
      setUser(res.user);
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const logout = useCallback(async () => {
    try { await post("/auth/logout"); } finally { setUser(null); }
  }, []);

  const value = useMemo(() => ({ user, loading, setUser, refresh, logout }), [user, loading, refresh, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

/** Signed-in, active user (only call inside protected routes). */
export function useUser() {
  const { user } = useAuth();
  if (!user) throw new Error("No user");
  return user;
}

/* ---------- Toasts ---------- */

type ToastKind = "success" | "error" | "info";
interface Toast { id: number; kind: ToastKind; title: string; body?: string }
interface ToastValue { notify: (kind: ToastKind, title: string, body?: string) => void; error: (err: unknown, fallback?: string) => void }

const ToastContext = createContext<ToastValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setToasts(list => list.filter(t => t.id !== id)), []);
  const notify = useCallback((kind: ToastKind, title: string, body?: string) => {
    const id = Date.now() + Math.random();
    setToasts(list => [...list.slice(-3), { id, kind, title, body }]);
    window.setTimeout(() => dismiss(id), kind === "error" ? 7000 : 4500);
  }, [dismiss]);
  const error = useCallback((err: unknown, fallback = "Something went wrong") => {
    if (err instanceof ApiError) notify("error", err.message || fallback, err.requestId ? `Reference ${err.requestId.slice(0, 8)}` : undefined);
    else notify("error", fallback);
  }, [notify]);
  const value = useMemo(() => ({ notify, error }), [notify, error]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map(t => {
          const Icon = t.kind === "success" ? CheckCircle2 : t.kind === "error" ? XCircle : Info;
          return (
            <div key={t.id} className={`toast ${t.kind}`} role={t.kind === "error" ? "alert" : "status"}>
              <Icon aria-hidden="true" />
              <div><strong>{t.title}</strong>{t.body && <p>{t.body}</p>}</div>
              <button aria-label="Dismiss" onClick={() => dismiss(t.id)}>×</button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}

/** Collects field errors from an ApiError for inline display. */
export function fieldErrors(error: unknown): Record<string, string> {
  return error instanceof ApiError ? error.fields : {};
}
