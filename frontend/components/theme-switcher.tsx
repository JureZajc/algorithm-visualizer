"use client";

import type { ReactNode } from "react";

import { useThemePreference } from "@/hooks/use-theme-preference";
import type { ThemePreference, ThemeStore } from "@/lib/theme";

const OPTIONS: { preference: ThemePreference; label: string; icon: ReactNode }[] = [
  {
    preference: "light",
    label: "Light",
    icon: (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
      </>
    ),
  },
  {
    preference: "dark",
    label: "Dark",
    icon: <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />,
  },
  {
    preference: "system",
    label: "System",
    icon: (
      <>
        <rect x="2" y="3" width="20" height="14" rx="2" />
        <path d="M8 21h8M12 17v4" />
      </>
    ),
  },
];

/** Chooses the light or dark theme, or the operating system's. The choice is remembered. */
export function ThemeSwitcher({ store }: { store?: ThemeStore }) {
  const [preference, setPreference] = useThemePreference(store);
  return (
    <div
      className="inline-flex w-fit shrink-0 gap-1 rounded-2xl border border-slate-200 bg-white/85 p-1.5 shadow-[0_18px_50px_rgba(15,23,42,0.07)] backdrop-blur"
      role="group"
      aria-label="Color theme"
    >
      {OPTIONS.map((option) => {
        const isChosen = preference === option.preference;
        return (
          <button
            className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-extrabold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-100 ${isChosen ? "bg-indigo-600 text-white shadow-lg shadow-indigo-200" : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"}`}
            type="button"
            key={option.preference}
            aria-pressed={isChosen}
            onClick={() => setPreference(option.preference)}
          >
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {option.icon}
            </svg>
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
