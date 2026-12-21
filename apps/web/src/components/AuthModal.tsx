"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { AuthUser } from "@/lib/types";

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

export function AuthModal({ open, onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result =
        mode === "login"
          ? await api.login({ email, password })
          : await api.signup({ name, email, password });
      onAuthenticated(result.user);
      setName("");
      setEmail("");
      setPassword("");
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-pitch-700 bg-pitch-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:p-6">
        <div className="mb-5 flex items-center justify-between">
          <h2 id="auth-modal-title" className="text-lg font-semibold text-white">
            {mode === "login" ? "Log in to Krikbuzz Live" : "Create your fan account"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="rounded-lg px-2 py-1 text-slate-400 hover:bg-pitch-800 hover:text-white focus:outline-none focus:ring-2 focus:ring-turf-400"
          >
            ✕
          </button>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-pitch-950 p-1">
          <button
            type="button"
            aria-pressed={mode === "login"}
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`rounded-lg py-2 text-sm font-medium transition ${
              mode === "login"
                ? "bg-amber-500 text-black"
                : "text-slate-300 hover:text-white"
            }`}
          >
            Log in
          </button>
          <button
            type="button"
            aria-pressed={mode === "signup"}
            onClick={() => {
              setMode("signup");
              setError(null);
            }}
            className={`rounded-lg py-2 text-sm font-medium transition ${
              mode === "signup"
                ? "bg-amber-500 text-black"
                : "text-slate-300 hover:text-white"
            }`}
          >
            Sign up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === "signup" && (
            <div>
              <label htmlFor="auth-name" className="mb-1 block text-xs text-slate-300">
                Display name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Virat Fan"
                className="min-h-11 w-full rounded-xl border border-pitch-700 bg-pitch-950 px-3 text-sm text-white placeholder-slate-500 focus:border-turf-400 focus:outline-none"
              />
            </div>
          )}

          {mode === "signup" && (
            <p className="rounded-xl bg-pitch-950 px-3 py-2 text-xs leading-relaxed text-slate-400">
              New accounts are fans. Admin access is provisioned separately and
              cannot be requested through public sign-up.
            </p>
          )}

          <div>
            <label htmlFor="auth-email" className="mb-1 block text-xs text-slate-300">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="fan@krikbuzz.live"
              className="min-h-11 w-full rounded-xl border border-pitch-700 bg-pitch-950 px-3 text-sm text-white placeholder-slate-500 focus:border-turf-400 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="mb-1 block text-xs text-slate-300">
              Password
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                required
                minLength={6}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="min-h-11 w-full rounded-xl border border-pitch-700 bg-pitch-950 px-3 pr-20 text-sm text-white placeholder-slate-500 focus:border-turf-400 focus:outline-none"
              />
              <button
                type="button"
                aria-controls="auth-password"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((visible) => !visible)}
                className="absolute inset-y-0 right-0 min-w-16 rounded-r-xl px-3 text-xs font-medium text-slate-300 hover:text-white focus:outline-none focus:ring-2 focus:ring-inset focus:ring-turf-400"
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-pitch-700 bg-pitch-800 px-3 py-2 text-xs text-slate-200"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="min-h-11 w-full rounded-xl bg-turf-500 text-sm font-semibold text-white transition hover:bg-turf-600 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-turf-400"
          >
            {loading
              ? "Please wait..."
              : mode === "login"
                ? "Log in"
                : "Create account"}
          </button>
        </form>
      </div>
    </div>
  );
}
