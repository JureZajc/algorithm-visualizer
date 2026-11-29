import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The dark theme overrides Tailwind's palette variables in app/globals.css. These tests keep that
// block complete for the colors the components use, and its notes true to Tailwind's values.

const root = path.resolve(__dirname, "..");
const tailwindTheme = readFileSync(path.join(root, "node_modules/tailwindcss/theme.css"), "utf8");
const globals = readFileSync(path.join(root, "app/globals.css"), "utf8");

const SHADES = ["50", "100", "200", "300", "400", "500", "600", "700", "800", "900", "950"];
const PALETTES = [...new Set([...tailwindTheme.matchAll(/--color-([a-z]+)-950:/g)].map((match) => match[1]))];

function variables(css: string) {
  return new Map([...css.matchAll(/(--color-[a-z]+(?:-\d+)?): ([^;]+);(?: \/\* ([^*]+) \*\/)?/g)].map((match) => [match[1], { value: match[2], note: match[3] }]));
}

const lightValues = variables(tailwindTheme);
const darkBlock = globals.match(/:root\[data-theme="dark"\] \{([^}]*)\}/)?.[1] ?? "";
const darkValues = variables(darkBlock);

/** Every palette color a component or the app names, such as "rose-700" or "white". */
function colorsInSource() {
  const colors = new Set<string>();
  const pattern = new RegExp(`-(white|(?:${PALETTES.join("|")})-(?:${SHADES.join("|")}))\\b`, "g");
  for (const directory of ["app", "components"]) {
    for (const file of readdirSync(path.join(root, directory), { recursive: true, encoding: "utf8" })) {
      if (!/\.tsx?$/.test(file)) continue;
      for (const match of readFileSync(path.join(root, directory, file), "utf8").matchAll(pattern)) colors.add(match[1]);
    }
  }
  return colors;
}

describe("the dark palette", () => {
  it("finds the palette and the override block", () => {
    expect(PALETTES).toContain("slate");
    expect(darkValues.size).toBeGreaterThan(SHADES.length);
  });

  it("has a dark value for every color the components use", () => {
    const colors = colorsInSource();
    expect(colors).toContain("indigo-600");
    const missing = [...colors].filter((color) => !darkValues.has(`--color-${color}`));
    expect(missing, "colors without a dark value in app/globals.css").toEqual([]);
  });

  it("overrides every shade of a palette it overrides", () => {
    const overridden = new Set([...darkValues.keys()].map((name) => name.match(/^--color-([a-z]+)-\d+$/)?.[1]).filter(Boolean));
    for (const palette of overridden) {
      expect(SHADES.filter((shade) => !darkValues.has(`--color-${palette}-${shade}`)), palette).toEqual([]);
    }
  });

  it("gives each shade the value of the counterpart its note names", () => {
    for (const [name, { value, note }] of darkValues) {
      expect(note, `${name} names its counterpart`).toBeDefined();
      if (note!.startsWith("between ")) continue;
      expect(value, `${name}: ${note}`).toBe(lightValues.get(`--color-${note}`)?.value);
    }
  });
});
