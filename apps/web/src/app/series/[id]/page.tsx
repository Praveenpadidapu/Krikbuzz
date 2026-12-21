"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { MatchInfo, SeriesInfo } from "@/lib/types";

function formatDate(value: string | null): string {
  if (!value) return "To be announced";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "To be announced";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function Fixture({ match }: { match: MatchInfo }) {
  const scheduledAt = match.startTime ?? match.scheduledAt;
  return (
    <article className="rounded-2xl border border-pitch-800 bg-pitch-900 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-turf-400">
            {match.format ?? "T20"} · {match.venue ?? "Venue to be announced"}
          </p>
          <h2 className="mt-1 text-sm font-bold text-white">
            {match.teamA} <span className="text-slate-400">vs</span> {match.teamB}
          </h2>
        </div>
        <span className="rounded-full border border-pitch-700 px-2.5 py-1 text-[10px] font-bold uppercase text-slate-200">
          {match.status}
        </span>
      </div>
      {match.status === "completed" ? (
        <div className="mt-3 space-y-1 text-xs">
          <p className="text-slate-300">{match.teamA}: {match.teamAScore ?? "Score unavailable"}</p>
          <p className="text-slate-300">{match.teamB}: {match.teamBScore ?? "Score unavailable"}</p>
          {match.result && <p className="pt-1 font-semibold text-turf-400">{match.result}</p>}
          {match.playerOfMatch && <p className="text-slate-400">Player of the match: {match.playerOfMatch}</p>}
        </div>
      ) : (
        <p className="mt-3 text-xs text-slate-400">
          {scheduledAt ? new Date(scheduledAt).toLocaleString("en-IN") : "Schedule to be announced"}
        </p>
      )}
    </article>
  );
}

export default function SeriesDetailPage() {
  const params = useParams<{ id: string }>();
  const seriesId = params.id;
  const [series, setSeries] = useState<SeriesInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api.getSeriesDetail(seriesId).then(({ series: result }) => {
      if (!active) return;
      setSeries(result);
      setError(null);
    }).catch((failure: unknown) => {
      if (!active) return;
      setError(failure instanceof ApiError && failure.status === 404
        ? "This series could not be found."
        : "Could not load series details. Please try again.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [seriesId]);

  return (
    <main className="classic-app min-h-screen px-3 py-5 pb-10 sm:px-5">
      <div className="mx-auto max-w-3xl space-y-5">
        <a
          href="/"
          className="inline-flex min-h-10 items-center text-sm font-semibold text-turf-400 underline underline-offset-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-turf-400"
        >
          ← Back to Krikbuzz
        </a>
        {loading ? (
          <p role="status" className="rounded-2xl border border-pitch-800 bg-pitch-900 p-5 text-sm text-slate-300">
            Loading series…
          </p>
        ) : error ? (
          <p role="alert" className="rounded-2xl border border-pitch-700 bg-pitch-900 p-5 text-sm text-slate-200">
            {error}
          </p>
        ) : series ? (
          <>
            <header className="rounded-2xl border border-pitch-800 bg-pitch-900 p-5">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-turf-400">
                {series.format} · {series.status}
              </p>
              <h1 className="mt-1 text-2xl font-bold text-white">{series.name}</h1>
              <p className="mt-2 text-sm text-slate-300">
                {formatDate(series.startDate)} – {formatDate(series.endDate)}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Teams: {series.teams.join(", ") || "To be announced"}
              </p>
            </header>

            <section className="overflow-hidden rounded-2xl border border-pitch-800 bg-pitch-900">
              <h2 className="border-b border-pitch-800 px-4 py-3 text-sm font-bold text-white">
                Points table
              </h2>
              {series.pointsTable.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-xs">
                    <thead className="text-[10px] uppercase tracking-wide text-slate-400">
                      <tr>
                        <th className="px-4 py-3">Team</th>
                        <th className="px-2 py-3 text-right">P</th>
                        <th className="px-2 py-3 text-right">W</th>
                        <th className="px-2 py-3 text-right">L</th>
                        <th className="px-2 py-3 text-right">NRR</th>
                        <th className="px-4 py-3 text-right">Pts</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-pitch-800">
                      {series.pointsTable.map((row) => (
                        <tr key={row.id}>
                          <th className="px-4 py-3 font-semibold text-white">{row.teamName}</th>
                          <td className="px-2 py-3 text-right text-slate-300">{row.played}</td>
                          <td className="px-2 py-3 text-right text-slate-300">{row.won}</td>
                          <td className="px-2 py-3 text-right text-slate-300">{row.lost}</td>
                          <td className="px-2 py-3 text-right text-slate-300">{row.netRunRate.toFixed(3)}</td>
                          <td className="px-4 py-3 text-right font-bold text-turf-400">{row.points}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="p-4 text-xs text-slate-400">No standings have been recorded.</p>
              )}
            </section>

            <section className="space-y-3">
              <header>
                <h2 className="text-lg font-bold text-white">Fixtures and results</h2>
                <p className="mt-1 text-xs text-slate-400">
                  Seeded schedules and sample results are illustrative, not official match data.
                </p>
              </header>
              {series.matches.length ? series.matches.map((match) => (
                <Fixture key={match.id} match={match} />
              )) : (
                <p className="rounded-2xl border border-pitch-800 bg-pitch-900 p-5 text-sm text-slate-400">
                  No fixtures are available for this series.
                </p>
              )}
            </section>
          </>
        ) : null}
      </div>
    </main>
  );
}
