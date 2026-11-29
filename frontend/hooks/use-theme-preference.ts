import { useCallback, useLayoutEffect, useSyncExternalStore } from "react";

import { applyTheme, DARK_SCHEME_QUERY, resolveTheme, THEME_STORAGE_KEY, themeStore, type ThemePreference, type ThemeStore } from "@/lib/theme";

/**
 * The chosen theme and a setter that saves and shows a new one. The preference is null until the
 * page hydrates, because the prerendered page cannot know it; the head script has already shown
 * the theme by then.
 */
export function useThemePreference(store: ThemeStore = themeStore) {
  const subscribe = useCallback(
    (listener: () => void) => {
      // Another tab chose a theme. A null key means that tab cleared the storage.
      const onStorage = (event: StorageEvent) => {
        if (event.key === null || event.key === THEME_STORAGE_KEY) listener();
      };
      window.addEventListener("storage", onStorage);
      const unsubscribe = store.subscribe(listener);
      return () => {
        window.removeEventListener("storage", onStorage);
        unsubscribe();
      };
    },
    [store],
  );
  const preference = useSyncExternalStore<ThemePreference | null>(subscribe, store.get, () => null);

  // Shows the theme before paint whenever the preference changes, and follows the system setting
  // while the preference does. It also runs on mount, because React's development remount clears
  // the attribute the head script set on <html>.
  useLayoutEffect(() => {
    const current = preference ?? store.get();
    const show = () => applyTheme(resolveTheme(current));
    show();
    if (current !== "system") return;
    const query = window.matchMedia(DARK_SCHEME_QUERY);
    query.addEventListener("change", show);
    return () => query.removeEventListener("change", show);
  }, [preference, store]);

  return [preference, store.set] as const;
}
