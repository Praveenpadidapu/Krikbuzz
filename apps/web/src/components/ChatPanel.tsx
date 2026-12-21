"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { AuthUser, ChatMessageItem } from "@/lib/types";

interface ChatPanelProps {
  matchId: string;
  liveMessages: ChatMessageItem[];
  token: string | null;
  user: AuthUser | null;
  onRequireAuth: () => void;
}

export function ChatPanel({
  matchId,
  liveMessages,
  token,
  user,
  onRequireAuth,
}: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getChatHistory(matchId)
      .then((res) => setMessages(res.messages))
      .catch(() => {});
  }, [matchId]);

  useEffect(() => {
    if (liveMessages.length === 0) return;
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const additions = liveMessages.filter((m) => !seen.has(m.id));
      if (additions.length === 0) return prev;
      return [...prev, ...additions].slice(-100);
    });
  }, [liveMessages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !user) {
      onRequireAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    setError(null);
    try {
      const res = await api.sendChat(matchId, trimmed, token);
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message],
      );
      setText("");
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) {
          setError("Slow down — max 5 messages every 10 seconds.");
        } else if (err.status === 422) {
          setError(`Blocked by moderation: ${err.message}`);
        } else {
          setError(err.message);
        }
      } else {
        setError("Could not send message.");
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <section
      aria-label="Live fan chat"
      className="flex h-[440px] flex-col rounded-2xl border border-pitch-800 bg-pitch-900"
    >
      <div className="border-b border-pitch-800 px-4 py-3">
        <h2 className="text-sm font-semibold text-white">Fan Chat</h2>
        <p className="text-[11px] text-slate-400">
          AI-moderated · Rate limit: 5 messages / 10s
        </p>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {messages.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-400">
            No messages yet. Start the banter!
          </p>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className="rounded-xl bg-pitch-950 px-3 py-2 text-xs"
            >
              <p className="font-semibold text-turf-400">{msg.userName}</p>
              <p className="mt-0.5 text-slate-200">{msg.text}</p>
            </div>
          ))
        )}
      </div>

      <form onSubmit={handleSend} className="border-t border-pitch-800 p-3 space-y-2">
        {error && (
          <p
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3 py-1.5 text-[11px] text-rose-200"
          >
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <input
            type="text"
            aria-label="Chat message"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={user ? "Say something…" : "Log in to chat…"}
            maxLength={500}
            className="flex-1 rounded-xl border border-pitch-700 bg-pitch-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-turf-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending}
            className="rounded-xl bg-turf-500 px-3.5 py-2 text-xs font-semibold text-pitch-950 hover:bg-turf-400 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-turf-400"
          >
            {user ? (sending ? "…" : "Send") : "Log in"}
          </button>
        </div>
      </form>
    </section>
  );
}
