import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ThemeSwitcher } from "@/components/theme-switcher";
import { createThemeStore, THEME_SCRIPT, THEME_STORAGE_KEY, type ThemePreference } from "@/lib/theme";

/** A system color scheme whose setting a test can change, as the OS would. */
function stubSystemScheme(prefersDark: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    get matches() {
      return prefersDark;
    },
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  };
  vi.spyOn(window, "matchMedia").mockImplementation(() => query as unknown as MediaQueryList);
  return {
    set(dark: boolean) {
      prefersDark = dark;
      act(() => listeners.forEach((listener) => listener()));
    },
    listenerCount: () => listeners.size,
  };
}

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const values = new Map(Object.entries(initial));
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => void values.delete(key),
    setItem: (key, value) => void values.set(key, value),
  };
}

const theme = () => document.documentElement.dataset.theme;

describe("the head script", () => {
  it.each<[string | null, boolean, string]>([
    ["dark", false, "dark"],
    ["light", true, "light"],
    [null, true, "dark"],
    [null, false, "light"],
    ["sepia", true, "dark"],
  ])("with %j saved and a dark system %j, shows the %s theme", (saved, prefersDark, expected) => {
    stubSystemScheme(prefersDark);
    window.localStorage.clear();
    if (saved) window.localStorage.setItem(THEME_STORAGE_KEY, saved);
    new Function(THEME_SCRIPT)();
    expect(theme()).toBe(expected);
    window.localStorage.clear();
  });

  it("follows the system when storage is blocked", () => {
    stubSystemScheme(true);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Blocked", "SecurityError");
    });
    new Function(THEME_SCRIPT)();
    expect(theme()).toBe("dark");
  });
});

describe("the theme store", () => {
  it("saves light and dark, and forgets the choice for system", () => {
    const storage = memoryStorage();
    const store = createThemeStore(() => storage);
    expect(store.get()).toBe("system");
    store.set("dark");
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(createThemeStore(() => storage).get()).toBe("dark");
    store.set("system");
    expect(storage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(store.get()).toBe("system");
  });

  it("reads anything else as system", () => {
    expect(createThemeStore(() => memoryStorage({ [THEME_STORAGE_KEY]: "sepia" })).get()).toBe("system");
  });

  it("keeps the choice in memory when storage is missing or full", () => {
    const missing = createThemeStore(() => null);
    missing.set("dark");
    expect(missing.get()).toBe("dark");

    const full = memoryStorage();
    full.setItem = () => {
      throw new DOMException("Full", "QuotaExceededError");
    };
    const store = createThemeStore(() => full);
    store.set("light");
    expect(store.get()).toBe("light");
  });

  it("tells subscribers about a new choice", () => {
    const store = createThemeStore(() => memoryStorage());
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.set("dark");
    unsubscribe();
    store.set("light");
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("ThemeSwitcher", () => {
  function renderSwitcher(saved: ThemePreference = "system") {
    const storage = memoryStorage(saved === "system" ? {} : { [THEME_STORAGE_KEY]: saved });
    render(<ThemeSwitcher store={createThemeStore(() => storage)} />);
    return storage;
  }

  const pressed = () => screen.getAllByRole("button", { pressed: true }).map((element) => element.textContent);

  it("shows the saved theme as chosen", () => {
    stubSystemScheme(false);
    renderSwitcher("dark");
    expect(pressed()).toEqual(["Dark"]);
    expect(theme()).toBe("dark");
  });

  it("shows and saves a chosen theme", () => {
    stubSystemScheme(false);
    const storage = renderSwitcher();
    expect(pressed()).toEqual(["System"]);
    expect(theme()).toBe("light");

    fireEvent.click(screen.getByRole("button", { name: "Dark" }));
    expect(pressed()).toEqual(["Dark"]);
    expect(theme()).toBe("dark");
    expect(storage.getItem(THEME_STORAGE_KEY)).toBe("dark");

    fireEvent.click(screen.getByRole("button", { name: "System" }));
    expect(pressed()).toEqual(["System"]);
    expect(theme()).toBe("light");
    expect(storage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it("follows the system setting only while System is chosen", () => {
    const system = stubSystemScheme(false);
    renderSwitcher();
    system.set(true);
    expect(theme()).toBe("dark");

    fireEvent.click(screen.getByRole("button", { name: "Light" }));
    expect(system.listenerCount()).toBe(0);
    system.set(false);
    system.set(true);
    expect(theme()).toBe("light");
  });

  it("takes up a theme another tab chose", () => {
    stubSystemScheme(false);
    const storage = renderSwitcher();
    storage.setItem(THEME_STORAGE_KEY, "dark");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: THEME_STORAGE_KEY, newValue: "dark" }));
    });
    expect(pressed()).toEqual(["Dark"]);
    expect(theme()).toBe("dark");
  });
});
