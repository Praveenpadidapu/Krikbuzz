import http from "http";
import { URL } from "url";
import { WebSocket, WebSocketServer } from "ws";
import { Ball } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { buildScoreboardSummary } from "../services/scoreboard";
import { BallWsEvent, MatchWsEvent } from "../types/events";
import { publishMatchEvent, subscribeMatchEvents } from "../lib/redis";

interface ClientState {
  ws: WebSocket;
  matchId: string;
  mode: "buffering" | "live";
  buffer: BallWsEvent[];
  lastSentSeq: number;
}

export function serializeBallEvent(ball: Ball): BallWsEvent {
  return {
    type: "ball",
    seq: ball.seq,
    matchId: ball.matchId,
    id: ball.id,
    cycle: ball.cycle,
    innings: ball.innings,
    overNumber: ball.overNumber,
    ballInOver: ball.ballInOver,
    batter: ball.batter,
    bowler: ball.bowler,
    striker: ball.strikerAfter ?? ball.batter,
    nonStriker: ball.nonStrikerAfter ?? "",
    currentBowler: ball.currentBowlerAfter ?? ball.bowler,
    runsBatter: ball.runsBatter,
    runsExtras: ball.runsExtras,
    totalRuns: ball.totalRuns,
    extraType: ball.extraType,
    isLegal: ball.isLegal,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    commentary: ball.commentary,
    scoreboard: buildScoreboardSummary(
      ball.scoreRuns,
      ball.scoreWickets,
      ball.scoreLegalBalls,
    ),
    createdAt: ball.createdAt.toISOString(),
  };
}

class MatchWsHub {
  private wss: WebSocketServer | null = null;
  private rooms = new Map<string, Set<ClientState>>();
  private pingTimer: NodeJS.Timeout | null = null;
  private unsubscribeRedis: (() => void) | null = null;

  attach(server: http.Server): void {
    if (this.wss) return;

    this.wss = new WebSocketServer({ server, path: "/ws" });

    this.unsubscribeRedis = subscribeMatchEvents((event) => {
      const matchEvent = event as unknown as MatchWsEvent;
      if (matchEvent.type === "ball") {
        this.deliverBall(matchEvent);
      } else if (
        matchEvent.type === "chat" ||
        matchEvent.type === "commentary" ||
        matchEvent.type === "leaderboard"
      ) {
        this.deliverEvent(matchEvent);
      }
    });

    this.wss.on("connection", (ws, req) => {
      void this.handleConnection(ws, req);
    });

    this.pingTimer = setInterval(() => {
      if (!this.wss) return;
      for (const client of this.wss.clients) {
        if (client.readyState === WebSocket.OPEN) {
          client.ping();
        }
      }
    }, 30_000);
  }

  private async handleConnection(
    ws: WebSocket,
    req: http.IncomingMessage,
  ): Promise<void> {
    const parsedUrl = new URL(req.url || "/ws", "http://localhost");
    const matchId = parsedUrl.searchParams.get("matchId")?.trim() || "demo";
    const sinceRaw = parsedUrl.searchParams.get("since");
    const sinceParsed = sinceRaw !== null ? Number.parseInt(sinceRaw, 10) : 0;
    const since = Number.isFinite(sinceParsed) && sinceParsed >= 0 ? sinceParsed : 0;

    // 1. Register client in BUFFERING mode before querying DB so zero live balls are lost.
    const state: ClientState = {
      ws,
      matchId,
      mode: "buffering",
      buffer: [],
      lastSentSeq: since,
    };

    let room = this.rooms.get(matchId);
    if (!room) {
      room = new Set<ClientState>();
      this.rooms.set(matchId, room);
    }
    room.add(state);

    const cleanup = () => {
      const targetRoom = this.rooms.get(matchId);
      if (targetRoom) {
        targetRoom.delete(state);
        if (targetRoom.size === 0) {
          this.rooms.delete(matchId);
        }
      }
    };

    ws.on("close", cleanup);
    ws.on("error", cleanup);

    try {
      // 2. Replay missed balls from PostgreSQL in strict ascending seq order.
      const missedBalls = await prisma.ball.findMany({
        where: {
          matchId,
          seq: { gt: since },
        },
        orderBy: { seq: "asc" },
      });

      if (ws.readyState !== WebSocket.OPEN) {
        cleanup();
        return;
      }

      for (const ball of missedBalls) {
        if (ball.seq > state.lastSentSeq) {
          ws.send(JSON.stringify(serializeBallEvent(ball)));
          state.lastSentSeq = ball.seq;
        }
      }

      // 3. Flush any live balls that arrived during replay, strictly newer & deduplicated.
      state.buffer.sort((a, b) => a.seq - b.seq);
      for (const bufferedEvent of state.buffer) {
        if (bufferedEvent.seq > state.lastSentSeq && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(bufferedEvent));
          state.lastSentSeq = bufferedEvent.seq;
        }
      }
      state.buffer = [];

      // 4. Switch socket to LIVE streaming mode.
      state.mode = "live";
    } catch (err) {
      console.error(`WS replay error for matchId=${matchId} since=${since}:`, err);
      if (ws.readyState === WebSocket.OPEN) {
        ws.close(1011, "Replay failed");
      }
      cleanup();
    }
  }

  broadcastBall(event: BallWsEvent): void {
    void publishMatchEvent(event);
    this.deliverBall(event);
  }

  private deliverBall(event: BallWsEvent): void {
    const room = this.rooms.get(event.matchId);
    if (!room || room.size === 0) return;

    // Pre-serialize once for all connected clients in this match room.
    const serialized = JSON.stringify(event);

    for (const client of room) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;

      if (client.mode === "buffering") {
        client.buffer.push(event);
      } else if (event.seq > client.lastSentSeq) {
        client.ws.send(serialized);
        client.lastSentSeq = event.seq;
      }
    }
  }

  broadcastEvent(event: Exclude<MatchWsEvent, BallWsEvent>): void {
    void publishMatchEvent(event);
    this.deliverEvent(event);
  }

  private deliverEvent(event: Exclude<MatchWsEvent, BallWsEvent>): void {
    const room = this.rooms.get(event.matchId);
    if (!room || room.size === 0) return;

    const serialized = JSON.stringify(event);

    for (const client of room) {
      if (client.ws.readyState === WebSocket.OPEN && client.mode === "live") {
        client.ws.send(serialized);
      }
    }
  }

  getConnectedCount(matchId?: string): number {
    if (matchId) {
      return this.rooms.get(matchId)?.size ?? 0;
    }
    let total = 0;
    for (const room of this.rooms.values()) {
      total += room.size;
    }
    return total;
  }

  getClientCount(): number {
    return this.wss?.clients.size ?? 0;
  }

  close(): void {
    if (this.unsubscribeRedis) {
      this.unsubscribeRedis();
      this.unsubscribeRedis = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.wss) {
      this.wss.close();
      this.wss = null;
    }
    this.rooms.clear();
  }
}

export const wsHub = new MatchWsHub();
