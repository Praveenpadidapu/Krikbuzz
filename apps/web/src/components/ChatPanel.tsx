"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { AuthUser, ChatMessageItem } from "@/lib/types";

interface ChatPanelProps {
  matchId: string;
  liveMessages: ChatMessageItem[];
  user: AuthUser | null;
  onRequireAuth: () => void;
}

export function ChatPanel({
  matchId,
  liveMessages,
  user,
  onRequireAuth,
}: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingHistory(true);
    setError(null);
    api
      .getChatHistory(matchId)
      .then((res) => {
        if (!active) return;
        setMessages((prev) => {
          const merged = new Map(res.messages.map((message) => [message.id, message]));
          for (const message of prev) merged.set(message.id, message);
          return [...merged.values()].slice(-100);
        });
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? `Could not load chat history: ${err.message}`
            : "Could not load chat history.",
        );
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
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
    if (!user) {
      onRequireAuth();
      return;
    }
    // const trimmed = text.trim();
    // if (!trimmed) return;

    const trimmed = text.trim();

if (!trimmed) {
  setError("Message cannot be empty.");
  return;
}

if (trimmed.length > 300) {
  setError("Message cannot exceed 300 characters.");
  return;
}

    setSending(true);
    setError(null);
    try {
      const res = await api.sendChat(matchId, trimmed);
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message],
      );
      setText("");
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) {
          setError("Please wait two seconds before sending another message.");
        } else if (err.status === 422) {
          setError(`Please revise your message: ${err.message}`);
        } else if (err.status === 401) {
          setError("Your session expired. Log in again to chat.");
        } else {
          setError("Could not send your message. Please try again.");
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
      className="flex h-[min(60dvh,520px)] min-h-[320px] flex-col rounded-2xl border border-pitch-800 bg-pitch-900 sm:h-[440px]"
    >
      <div className="border-b border-pitch-800 px-4 py-3">
        <h2 className="text-sm font-semibold text-white">Fan Chat</h2>
        <p className="text-[11px] text-slate-400">
          AI-assisted moderation · 1 message every 2 seconds · 300 characters max
        </p>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto overscroll-contain p-3">
        {loadingHistory && messages.length === 0 ? (
          <p role="status" className="py-10 text-center text-xs text-slate-400">
            Loading chat…
          </p>
        ) : messages.length === 0 ? (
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
              <p className="mt-0.5 whitespace-pre-wrap break-words text-slate-200">{msg.text}</p>
            </div>
          ))
        )}
      </div>

      <form onSubmit={handleSend} className="border-t border-pitch-800 p-3 space-y-2">
        {error && (
          <p
            role="alert"
            className="rounded-xl border border-pitch-700 bg-pitch-800 px-3 py-1.5 text-[11px] text-slate-200"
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
            maxLength={300}
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-pitch-700 bg-pitch-950 px-3 text-sm text-white placeholder-slate-500 focus:border-turf-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending}
            className="rounded-xl bg-turf-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-turf-600 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-turf-400"
          >
            {user ? (sending ? "…" : "Send") : "Log in"}
          </button>
        </div>
      </form>
    </section>
  );
}
