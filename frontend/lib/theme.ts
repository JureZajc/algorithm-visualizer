/** The theme a person chose. "system" follows the operating system's light or dark setting. */
export type ThemePreference = "light" | "dark" | "system";
/** The theme the page shows, which `<html data-theme>` names. */
export type Theme = "light" | "dark";

export interface ThemeStore {
  get(): ThemePreference;
  set(preference: ThemePreference): void;
  subscribe(listener: () => void): () => void;
}

/** Holds the chosen theme. It is absent while the page follows the system. */
export const THEME_STORAGE_KEY = "algorithm-visualizer:theme";
export const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";

export function parseThemePreference(raw: string | null): ThemePreference {
  return raw === "light" || raw === "dark" ? raw : "system";
}

export function resolveTheme(preference: ThemePreference): Theme {
  if (preference !== "system") return preference;
  return window.matchMedia(DARK_SCHEME_QUERY).matches ? "dark" : "light";
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

/**
 * Runs in `<head>` while the HTML is parsed, so the first paint already shows the saved theme, or
 * the system's when none is saved. It resolves the preference as `parseThemePreference` and
 * `resolveTheme` do.
 */
export const THEME_SCRIPT =
  `(function(){var t;try{t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})}catch(e){}` +
  `if(t!=="light"&&t!=="dark")t=matchMedia(${JSON.stringify(DARK_SCHEME_QUERY)}).matches?"dark":"light";` +
  `document.documentElement.dataset.theme=t})()`;

// Storage can be missing or blocked. Once a read or write fails, the preference is kept in memory
// for the rest of the page, so a choice still applies although it is not remembered.
export function createThemeStore(getStorage: () => Storage | null): ThemeStore {
  const listeners = new Set<() => void>();
  let memory: ThemePreference | null = null;

  function write(preference: ThemePreference) {
    if (memory) {
      memory = preference;
      return;
    }
    try {
      const storage = getStorage();
      if (!storage) throw new Error("Storage is unavailable.");
      if (preference === "system") storage.removeItem(THEME_STORAGE_KEY);
      else storage.setItem(THEME_STORAGE_KEY, preference);
    } catch {
      memory = preference;
    }
  }

  return {
    get() {
      if (memory) return memory;
      try {
        return parseThemePreference(getStorage()?.getItem(THEME_STORAGE_KEY) ?? null);
      } catch {
        memory = "system";
        return memory;
      }
    },
    set(preference) {
      write(preference);
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export const themeStore = createThemeStore(() => window.localStorage);
