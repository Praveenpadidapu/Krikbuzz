import { createRequire } from "module";

const require = createRequire(import.meta.url);
const WebSocket = require("ws");

const API_BASE = process.env.API_BASE || "http://localhost:4000";
const WS_URL = process.env.WS_URL || "ws://localhost:4000/ws";
const MATCH_ID = process.env.MATCH_ID || "demo";
const CLIENT_COUNT = Number(process.env.CLIENT_COUNT || 50);
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL || "admin@krikbuzz.live";
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || "Admin@12345";

// function percentile(sorted, p) {
//   if (sorted.length === 0) return 0;
//   const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
//   return sorted[idx];
// }

function percentile(sorted, p) {
  if (!sorted.length) return 0;

  const index = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, index)];
}

async function main() {
  // 1. Login as admin to trigger a controlled live delivery.
  const loginRes = await fetch(`${API_BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  if (!loginRes.ok) throw new Error(`Admin login failed: ${loginRes.status}`);
  const { token } = await loginRes.json();

  // 2. Get current lastSeq so clients subscribe to live balls only.
  const matchesRes = await fetch(`${API_BASE}/api/matches`);
  const { matches } = await matchesRes.json();
  const match = matches.find((m) => m.id === MATCH_ID);
  const startSeq = match?.lastSeq ?? 0;

  // 3. Connect 50 concurrent WebSocket clients.
  const clients = [];
  const latencies = [];
  let receivedCount = 0;

  let resolveAll;
  const allReceived = new Promise((resolve, reject) => {
    resolveAll = resolve;
    setTimeout(
      () => reject(new Error(`Timeout: only ${receivedCount}/${CLIENT_COUNT} received the ball`)),
      5000,
    );
  });

  const openPromises = [];
  let sentAt = 0;
  const expectedSeq = startSeq + 1;

  // for (let i = 0; i < CLIENT_COUNT; i += 1) {
  //   openPromises.push(
  //     new Promise((resolve, reject) => {
  //       const ws = new WebSocket(`${WS_URL}?matchId=${MATCH_ID}&since=${startSeq}`);
  //       clients.push(ws);
  //       ws.once("open", resolve);
  //       ws.once("error", reject);
  //       ws.on("message", (raw) => {
  //         const msg = JSON.parse(raw.toString());
  //         if (msg.type === "ball" && msg.seq === expectedSeq) {
  //           const elapsed = Date.now() - sentAt;
  //           latencies.push(elapsed);
  //           receivedCount += 1;
  //           if (receivedCount === CLIENT_COUNT) {
  //             resolveAll();
  //           }
  //         }
  //       });
  //     }),
  //   );
  // }

  for (let i = 0; i < CLIENT_COUNT; i += 1) {
  openPromises.push(
    new Promise((resolve, reject) => {
      const ws = new WebSocket(`${WS_URL}?matchId=${MATCH_ID}&since=${startSeq}`);
      clients.push(ws);
      ws.once("open", resolve);
      ws.once("error", reject);
      ws.on("message", (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "ball" && msg.seq === expectedSeq) {
          const elapsed = Date.now() - sentAt;
          latencies.push(elapsed);
          receivedCount += 1;
          if (receivedCount === CLIENT_COUNT) {
            resolveAll();
          }
        }
      });
    }),

    const connectionTimeout = setTimeout(() => {
  if (ws.readyState !== WebSocket.OPEN) {
    ws.terminate();
    reject(new Error("WebSocket connection timeout"));
  }
}, 5000);

ws.once("open", () => {
  clearTimeout(connectionTimeout);
  resolve();
});

ws.once("error", (error) => {
  clearTimeout(connectionTimeout);
  reject(error);
});

    
  );
}
 

  await Promise.all(openPromises);
  // Small pause so all sockets complete DB replay check and enter LIVE mode.
  await new Promise((r) => setTimeout(r, 250));

  // 4. Emit one ball and measure delivery latency across all 50 clients.
  sentAt = Date.now();
  const simRes = await fetch(`${API_BASE}/api/matches/${MATCH_ID}/simulate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ batter: "V. Kohli", bowler: "P. Cummins", runsBatter: 4 }),
  });
  if (!simRes.ok) throw new Error(`Simulate failed: ${simRes.status}`);

  await allReceived;
  for (const ws of clients) ws.close();

  latencies.sort((a, b) => a - b);
  const p50 = percentile(latencies, 50);
  const p95 = percentile(latencies, 95);
  const max = latencies[latencies.length - 1];

  console.log(
    JSON.stringify({
      clients: CLIENT_COUNT,
      received: receivedCount,
      expectedSeq,
      p50Ms: p50,
      p95Ms: p95,
      maxMs: max,
      passedUnder1s: max < 1000 && receivedCount === CLIENT_COUNT,
    }),
  );

  finally {
  for (const ws of clients) {
    if (
      ws.readyState === WebSocket.OPEN ||
      ws.readyState === WebSocket.CONNECTING
    ) {
      ws.terminate();
    }
  }
}

  if (max >= 1000 || receivedCount !== CLIENT_COUNT) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
