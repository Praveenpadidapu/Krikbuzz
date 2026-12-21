"use client";

import type { AppSection } from "./BottomNavigation";

export interface DashboardData {
  generatedAt: string;
  counts: {
    liveNow: number;
    today: number;
    upcoming: number;
    completed: number;
    activeSeries: number;
  };
  liveMatch: { id: string; title: string; teamA: string; teamB: string } | null;
  favorites: number | null;
  predictions: { points: number; rank: number | null; accuracy: number } | null;
  topPerformer: { name: string; runs: number } | null;
  runsByOver: Array<{ over: number; runs: number; wickets: number }>;
  recentActivity: Array<{ id: string; at: string; matchId: string; text: string }>;
  announcement: string | null;
}

interface HomeDashboardProps {
  data: DashboardData | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onResumeMatch: () => void;
  onSelect: (section: AppSection) => void;
}

function SummaryCard({
  title,
  value,
  detail,
  action,
}: {
  title: string;
  value: string | number;
  detail?: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <article className="min-w-0 rounded-xl border border-pitch-800 bg-pitch-900 p-3">
      <p className="text-xs font-medium text-slate-400">{title}</p>
      <p className="mt-1 truncate text-2xl font-semibold leading-8 text-white tabular-nums">{value}</p>
      {detail && <p className="mt-1 truncate text-xs text-slate-400">{detail}</p>}
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="mt-2 inline-flex min-h-9 items-center rounded-lg border border-pitch-700 px-3 text-xs font-semibold text-turf-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-turf-400"
        >
          {action.label}
        </button>
      )}
    </article>
  );
}

export default function HomeDashboard({
  data,
  loading,
  error,
  onRetry,
  onResumeMatch,
  onSelect,
}: HomeDashboardProps) {
  if (loading && !data) {
    return (
      <section aria-label="Loading dashboard" aria-busy="true">
        <div className="mb-4 h-6 w-40 animate-pulse rounded bg-pitch-800" />
        <div className="grid grid-cols-2 gap-2">
          {Array.from({ length: 8 }, (_, index) => (
            <div key={index} className="h-24 animate-pulse rounded-xl border border-pitch-800 bg-pitch-900" />
          ))}
        </div>
      </section>
    );
  }

  if (error && !data) {
    return (
      <section role="alert" className="rounded-xl border border-pitch-700 bg-pitch-900 p-4">
        <p className="text-sm font-semibold text-white">Dashboard unavailable</p>
        <p className="mt-1 text-xs text-slate-400">{error}</p>
        <button type="button" onClick={onRetry} className="mt-3 min-h-9 rounded-lg border border-pitch-700 px-3 text-xs font-semibold text-turf-400">
          Try again
        </button>
      </section>
    );
  }

  if (!data) return null;

  return (
    <section className="space-y-4">
      <header className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-turf-400">Match day</p>
          <h1 className="mt-1 text-lg font-semibold text-white">Your cricket dashboard</h1>
        </div>
        <button type="button" onClick={() => onSelect("matches")} className="min-h-9 shrink-0 text-xs font-semibold text-turf-400 underline underline-offset-4">
          All matches
        </button>
      </header>

      <div className="grid grid-cols-2 gap-2">
        <SummaryCard
          title="Live now"
          value={data.counts.liveNow}
          detail={data.liveMatch?.title ?? "No live matches"}
          action={data.liveMatch ? { label: "Resume", onClick: onResumeMatch } : undefined}
        />
        <SummaryCard title="Today" value={data.counts.today} detail="matches scheduled" />
        <SummaryCard title="Upcoming" value={data.counts.upcoming} detail="fixtures" />
        <SummaryCard title="Completed" value={data.counts.completed} detail="results" />
        <SummaryCard
          title="My favorites"
          value={data.favorites ?? "—"}
          detail={data.favorites === null ? "Sign in to sync favorites" : "saved matches"}
          action={{ label: "View favorites", onClick: () => onSelect("more") }}
        />
        <SummaryCard
          title="My predictions"
          value={data.predictions ? `${data.predictions.points} pts` : "—"}
          detail={data.predictions
            ? `Rank ${data.predictions.rank ?? "—"} · ${data.predictions.accuracy}% accuracy`
            : "Sign in to see your stats"}
        />
        <SummaryCard
          title="Top performer"
          value={data.topPerformer?.name ?? "—"}
          detail={data.topPerformer ? `${data.topPerformer.runs} runs` : "No recorded innings"}
        />
        <SummaryCard
          title="Active series"
          value={data.counts.activeSeries}
          detail="tournaments"
          action={{ label: "Browse series", onClick: () => onSelect("series") }}
        />
      </div>

      <article className="rounded-xl border border-pitch-800 bg-pitch-900 p-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-white">Runs by over</h2>
          {data.liveMatch && <span className="truncate text-xs text-slate-400">{data.liveMatch.teamA} vs {data.liveMatch.teamB}</span>}
        </div>
        {data.runsByOver.length ? (
          <div className="mt-3 flex h-24 items-end gap-2" role="img" aria-label="Runs per over for the live match">
            {data.runsByOver.map((item) => {
              const maxRuns = Math.max(1, ...data.runsByOver.map((over) => over.runs));
              return (
                <div key={item.over} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                  <span className="text-[10px] tabular-nums text-slate-400">{item.runs}</span>
                  <div className="w-full rounded-t bg-turf-400" style={{ height: `${Math.max(8, item.runs / maxRuns * 58)}px` }} />
                  <span className="text-[9px] text-slate-500">{item.over}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="mt-3 text-xs text-slate-400">Over data will appear when a live match has recorded balls.</p>
        )}
      </article>

      <article className="rounded-xl border border-pitch-800 bg-pitch-900 p-3">
        <h2 className="text-sm font-semibold text-white">Recent activity</h2>
        {data.recentActivity.length ? (
          <ul className="mt-2 divide-y divide-pitch-800">
            {data.recentActivity.map((item) => (
              <li key={item.id} className="py-2 text-xs text-slate-300">
                <span>{item.text}</span>
                <time className="ml-2 whitespace-nowrap text-[10px] text-slate-500" dateTime={item.at}>
                  {new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" }).format(new Date(item.at))}
                </time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-xs text-slate-400">No recent milestones or results.</p>
        )}
      </article>
    </section>
  );
}
