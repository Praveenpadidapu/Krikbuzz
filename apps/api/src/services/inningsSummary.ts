import { env } from "../config/env";
import { prisma } from "../lib/prisma";
import { buildMatchFactSheetFromBalls } from "./matchFacts";

function hasRealGeminiKey(): boolean {
  const key = env.GEMINI_API_KEY?.trim();
  return Boolean(key && key.length > 10 && !key.startsWith("your-gemini-api-key"));
}

/**
 * Generates and persists a 3-highlight summary for a completed innings (G2).
 */
export async function generateInningsSummary(
  matchId: string,
  cycle: number,
  innings: number,
): Promise<string[]> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { id: true, title: true, innings: true },
  });
  if (!match) return [];

  const balls = await prisma.ball.findMany({
    where: { matchId, cycle, innings },
    orderBy: { seq: "asc" },
  });
  if (balls.length === 0) return [];

  const facts = buildMatchFactSheetFromBalls({ ...match, innings }, balls);
  const topBatter = facts.topBatters[0];
  const topBowler = facts.topBowlers[0];

  const fallbackHighlights: string[] = [
    `Finished at ${facts.score} in ${facts.overs} overs (run rate ${facts.runRate}).`,
    topBatter
      ? `Top scorer: ${topBatter.name} with ${topBatter.runs} off ${topBatter.balls} ball(s) (${topBatter.fours}x4, ${topBatter.sixes}x6).`
      : "No dominant batting performance recorded.",
    topBowler
      ? `Pick of the bowlers: ${topBowler.name} with ${topBowler.wickets}/${topBowler.runsConceded} in ${topBowler.overs} overs.`
      : "Bowlers shared the duties evenly.",
  ];

  let highlights = fallbackHighlights;

  if (hasRealGeminiKey()) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        env.GEMINI_MODEL,
      )}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY!)}`;

      const prompt = [
        "Summarize this completed cricket innings in EXACTLY 3 concise highlight bullet points.",
        "Use ONLY numbers present in the JSON below. Never invent stats.",
        'Respond ONLY with valid JSON: {"highlights": ["...", "...", "..."]}.',
        `Innings facts: ${JSON.stringify(facts)}`,
      ].join("\n");

      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json",
          },
        }),
      });

      if (response.ok) {
        const data = (await response.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (raw) {
          const parsed = JSON.parse(raw) as { highlights?: string[] };
          if (Array.isArray(parsed.highlights) && parsed.highlights.length === 3) {
            highlights = parsed.highlights.map((h) => String(h).trim()).slice(0, 3);
          }
        }
      }
    } catch {
      // Keep deterministic highlights.
    } finally {
      clearTimeout(timeout);
    }
  }

  await prisma.matchSummary.upsert({
    where: { matchId_cycle_innings: { matchId, cycle, innings } },
    update: { highlightsJson: JSON.stringify(highlights) },
    create: {
      matchId,
      cycle,
      innings,
      highlightsJson: JSON.stringify(highlights),
    },
  });

  return highlights;
}
