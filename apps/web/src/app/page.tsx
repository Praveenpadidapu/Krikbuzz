"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { AuthUser, MatchInfo } from "@/lib/types";
import { useMatchSocket } from "@/hooks/useMatchSocket";
import { ScoreboardHeader } from "@/components/ScoreboardHeader";
import { BallFeed } from "@/components/BallFeed";
import { PredictionsPanel } from "@/components/PredictionsPanel";
import { ChatPanel } from "@/components/ChatPanel";
import { AskMatchPanel } from "@/components/AskMatchPanel";
import { AuthModal } from "@/components/AuthModal";

type MobileTab = "feed" | "predict" | "chat" | "ask";

const MATCH_ID = "demo";
const TOKEN_KEY = "krikbuzz_token";
const USER_KEY = "krikbuzz_user";

export default function HomePage() {
  const [match, setMatch] = useState<MatchInfo | null>(null);
  const [loadingMatch, setLoadingMatch] = useState(true);
  const [matchError, setMatchError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<MobileTab>("feed");
  const [authOpen, setAuthOpen] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);

  const {
    balls,
    lastSeq,
    connectionState,
    latestLeaderboard,
    liveChatMessages,
  } = useMatchSocket(MATCH_ID);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  useEffect(() => {
    const latest = balls[0];
    if (!latest) return;
    try {
      localStorage.setItem("krikbuzz_last_score", JSON.stringify(latest.scoreboard));
    } catch {
      // Ignore storage errors.
    }
  }, [balls]);

  useEffect(() => {
    try {
      const savedToken = localStorage.getItem(TOKEN_KEY);
      const savedUser = localStorage.getItem(USER_KEY);
      if (savedToken && savedUser) {
        setToken(savedToken);
        setUser(JSON.parse(savedUser) as AuthUser);
      }
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    api
      .getMatches()
      .then((res) => {
        if (!mounted) return;
        const found = res.matches.find((m) => m.id === MATCH_ID) ?? res.matches[0] ?? null;
        setMatch(found);
        setMatchError(null);
      })
      .catch((err) => {
        if (!mounted) return;
        setMatchError(err instanceof Error ? err.message : "Could not load match");
      })
      .finally(() => {
        if (mounted) setLoadingMatch(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  const handleAuthenticated = (newToken: string, newUser: AuthUser) => {
    setToken(newToken);
    setUser(newUser);
    try {
      localStorage.setItem(TOKEN_KEY, newToken);
      localStorage.setItem(USER_KEY, JSON.stringify(newUser));
    } catch {
      // Ignore storage errors.
    }
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    } catch {
      // Ignore storage errors.
    }
  };

  const latestBall = balls[0];

  const tabs: Array<{ id: MobileTab; label: string }> = [
    { id: "feed", label: "Feed" },
    { id: "predict", label: "Predict" },
    { id: "chat", label: "Chat" },
    { id: "ask", label: "Ask AI" },
  ];

  return (
    <div className="min-h-screen bg-pitch-950 text-slate-100">
      <ScoreboardHeader
        match={match}
        latestBall={latestBall}
        connectionState={connectionState}
        lastSeq={lastSeq}
        user={user}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
      />

      <main className="mx-auto max-w-6xl px-4 py-4">
        {matchError && (
          <div
            role="alert"
            className="mb-4 rounded-2xl border border-rose-500/40 bg-rose-950/50 px-4 py-3 text-xs text-rose-200"
          >
            Unable to connect to Krikbuzz API ({matchError}). Make sure the backend server is running.
          </div>
        )}

        {/* Mobile navigation tabs */}
        <nav
          aria-label="Match centre sections"
          className="mb-4 grid grid-cols-4 gap-1 rounded-2xl border border-pitch-800 bg-pitch-900 p-1 lg:hidden"
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-current={activeTab === tab.id ? "page" : undefined}
              className={`rounded-xl py-2 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-turf-400 ${
                activeTab === tab.id
                  ? "bg-turf-500 text-pitch-950"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        {/* Responsive layout: tabbed on mobile, 3-column command centre on desktop */}
        <div className="grid gap-4 lg:grid-cols-12">
          <div
            className={`${
              activeTab === "feed" ? "block" : "hidden"
            } lg:col-span-5 lg:block`}
          >
            <BallFeed balls={balls} loading={loadingMatch} />
          </div>

          <div
            className={`${
              activeTab === "predict" ? "block" : "hidden"
            } space-y-4 lg:col-span-3 lg:block`}
          >
            <PredictionsPanel
              matchId={MATCH_ID}
              latestBall={latestBall}
              liveLeaderboard={latestLeaderboard}
              token={token}
              user={user}
              onRequireAuth={() => setAuthOpen(true)}
            />
          </div>

          <div className="space-y-4 lg:col-span-4">
            <div className={`${activeTab === "chat" ? "block" : "hidden"} lg:block`}>
              <ChatPanel
                matchId={MATCH_ID}
                liveMessages={liveChatMessages}
                token={token}
                user={user}
                onRequireAuth={() => setAuthOpen(true)}
              />
            </div>

            <div className={`${activeTab === "ask" ? "block" : "hidden"} lg:block`}>
              <AskMatchPanel matchId={MATCH_ID} />
            </div>
          </div>
        </div>
      </main>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
