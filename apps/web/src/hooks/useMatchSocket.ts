"use client";

import { useEffect, useRef, useState } from "react";
import { WS_BASE } from "@/lib/api";
import {
  BallItem,
  ChatMessageItem,
  ConnectionState,
  LeaderboardEntry,
} from "@/lib/types";

interface UseMatchSocketResult {
  balls: BallItem[];
  lastSeq: number;
  connectionState: ConnectionState;
  latestLeaderboard: LeaderboardEntry[] | null;
  liveChatMessages: ChatMessageItem[];
}

export function useMatchSocket(matchId: string): UseMatchSocketResult {
  const [balls, setBalls] = useState<BallItem[]>([]);
  const [lastSeq, setLastSeq] = useState(0);
  const [connectionState, setConnectionState] =
    useState<ConnectionState>("connecting");
  const [latestLeaderboard, setLatestLeaderboard] = useState<
    LeaderboardEntry[] | null
  >(null);
  const [liveChatMessages, setLiveChatMessages] = useState<ChatMessageItem[]>(
    [],
  );

  const lastSeqRef = useRef(0);
  const seenSeqsRef = useRef(new Set<number>());

  useEffect(() => {
    let active = true;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    setBalls([]);
    setLastSeq(0);
    setLiveChatMessages([]);
    setLatestLeaderboard(null);
    lastSeqRef.current = 0;
    seenSeqsRef.current.clear();

    const connect = () => {
      if (!active) return;
      setConnectionState(attempt === 0 ? "connecting" : "reconnecting");

      const url = `${WS_BASE}/ws?matchId=${encodeURIComponent(
        matchId,
      )}&since=${lastSeqRef.current}`;
      ws = new WebSocket(url);

      ws.onopen = () => {
        if (!active) return;
        attempt = 0;
        setConnectionState("live");
      };

      ws.onmessage = (event) => {
        if (!active) return;
        try {
          const payload = JSON.parse(event.data as string);

          if (payload.type === "ball") {
            const ball = payload as BallItem;
            if (
              ball.isWicket &&
              typeof Notification !== "undefined" &&
              Notification.permission === "granted"
            ) {
              new Notification(`Wicket in ${ball.matchId}`, {
                body: `${ball.bowler} dismissed ${ball.batter}. ${ball.scoreboard.runs}/${ball.scoreboard.wickets}`,
                tag: `wicket-${ball.seq}`,
              });
            }
            // Defense-in-depth deduplication on the client.
            if (seenSeqsRef.current.has(ball.seq)) return;
            seenSeqsRef.current.add(ball.seq);

            if (ball.seq > lastSeqRef.current) {
              lastSeqRef.current = ball.seq;
              setLastSeq(ball.seq);
            }

            setBalls((prev) => {
              const next = [...prev, ball].sort((a, b) => b.seq - a.seq);
              return next.slice(0, 120);
            });
          } else if (payload.type === "commentary") {
            setBalls((prev) =>
              prev.map((item) =>
                item.seq === payload.seq
                  ? { ...item, commentary: payload.commentary }
                  : item,
              ),
            );
          } else if (payload.type === "leaderboard") {
            setLatestLeaderboard(payload.leaderboard as LeaderboardEntry[]);
          } else if (payload.type === "chat") {
            const msg = payload.message as ChatMessageItem;
            setLiveChatMessages((prev) => {
              if (prev.some((existing) => existing.id === msg.id)) return prev;
              return [...prev, msg].slice(-100);
            });
          }
        } catch {
          // Ignore malformed frames cleanly.
        }
      };

      ws.onclose = () => {
        if (!active) return;
        attempt += 1;
        setConnectionState("reconnecting");
        const delay = Math.min(1000 * Math.pow(1.6, attempt), 8000);
        reconnectTimer = setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      active = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [matchId]);

  return {
    balls,
    lastSeq,
    connectionState,
    latestLeaderboard,
    liveChatMessages,
  };
}
