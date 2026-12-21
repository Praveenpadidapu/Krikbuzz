"use client";

export type AppSection = "home" | "matches" | "series" | "ask" | "more";

interface BottomNavigationProps {
  active: AppSection;
  onSelect: (section: AppSection) => void;
}

const ITEMS: Array<{ id: AppSection; label: string }> = [
  { id: "home", label: "Home" },
  { id: "matches", label: "Matches" },
  { id: "series", label: "Series" },
  { id: "ask", label: "Ask AI" },
  { id: "more", label: "More" },
];

function NavigationIcon({ section }: { section: AppSection }) {
  const common = {
    className: "h-5 w-5",
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };

  if (section === "home") {
    return (
      <svg {...common}>
        <path d="m3 10 9-7 9 7" />
        <path d="M5 9v11h14V9M9 20v-6h6v6" />
      </svg>
    );
  }
  if (section === "matches") {
    return (
      <svg {...common}>
        <path d="M4 5h16M4 12h16M4 19h16" />
        <circle cx="7" cy="5" r="1" fill="currentColor" />
        <circle cx="17" cy="12" r="1" fill="currentColor" />
        <circle cx="9" cy="19" r="1" fill="currentColor" />
      </svg>
    );
  }
  if (section === "series") {
    return (
      <svg {...common}>
        <path d="M7 3h10v4a5 5 0 0 1-10 0V3Z" />
        <path d="M7 5H4v2a4 4 0 0 0 4 4M17 5h3v2a4 4 0 0 1-4 4M12 12v5m-4 4h8m-7 0v-4h6v4" />
      </svg>
    );
  }
  if (section === "ask") {
    return (
      <svg {...common}>
        <path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5 8 8 0 0 1-3.8-.9L4 20l1.5-4A7.5 7.5 0 1 1 20 11.5Z" />
        <path d="M10 9.5a2 2 0 1 1 3.5 1.3c-.9.9-1.5 1-1.5 2.2m0 2h.01" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="5" cy="12" r="1" fill="currentColor" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
      <circle cx="19" cy="12" r="1" fill="currentColor" />
    </svg>
  );
}

export function BottomNavigation({ active, onSelect }: BottomNavigationProps) {
  return (
    <nav
      aria-label="Main navigation"
      className="bottom-navigation fixed inset-x-0 bottom-0 z-40 border-t px-2 pt-1.5 backdrop-blur"
    >
      <div className="mx-auto grid max-w-xl grid-cols-5">
        {ITEMS.map((item) => {
          const selected = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              aria-label={item.label}
              aria-current={selected ? "page" : undefined}
              className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-turf-400 ${
                selected ? "text-turf-400" : "text-slate-400"
              }`}
            >
              <NavigationIcon section={item.id} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
