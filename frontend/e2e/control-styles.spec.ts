import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type Locator, type Page } from "@playwright/test";

// Fails a test on any uncaught exception or console error.
const test = base.extend<{ pageErrors: string[] }>({
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      await use(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

/** Runs axe on the settled page and fails on serious and critical violations, as the smoke suite does. */
async function expectNoSeriousViolations(page: Page, state: string) {
  // A resize can cancel a transition, which rejects its promise; the page has settled either way.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation instanceof CSSTransition)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
  const { violations } = await new AxeBuilder({ page }).analyze();
  const blocking = violations
    .filter((violation) => violation.impact === "serious" || violation.impact === "critical")
    .map((violation) => {
      const targets = violation.nodes.slice(0, 5).map((node) => node.target.join(" "));
      return `${violation.id} (${violation.impact}): ${violation.help} at ${targets.join(", ")}`;
    });
  expect(blocking, `axe found serious or critical violations ${state}`).toEqual([]);
}

async function openCategory(page: Page, name: string) {
  await page.goto("/");
  const tab = page.getByRole("navigation", { name: "Visualizer mode" }).getByRole("button", { name, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Algorithm overview" }).or(page.getByRole("heading", { name: "Ready to compare" }))).toBeVisible();
}

async function chooseBacktracking(page: Page, algorithm: string) {
  await page.getByRole("combobox", { name: "Backtracking algorithm" }).selectOption({ label: algorithm });
}

async function chooseCustomGraph(page: Page) {
  await page.getByRole("region", { name: "Graph controls" }).getByRole("combobox", { name: "Graph", exact: true }).selectOption({ label: "Custom graph" });
  await expect(page.getByRole("heading", { name: "Custom graph editor" })).toBeVisible();
}

/** Adds a node in the custom graph editor and places it on the canvas. */
async function addNode(page: Page, id: string) {
  await page.getByRole("textbox", { name: "Node ID" }).fill(id);
  await page.getByRole("button", { name: "Add node" }).click();
  await page.getByRole("img", { name: "Weighted graph algorithm visualization" }).click();
  await expect(page.getByRole("button", { name: `Remove node ${id}` })).toBeVisible();
}

/** The computed font size and weight, such as "14px 700". */
function fontOf(control: Locator) {
  return control.evaluate((element) => {
    const style = getComputedStyle(element);
    return `${style.fontSize} ${style.fontWeight}`;
  });
}

/**
 * Focuses a control so that it matches :focus-visible, as keyboard focus does: after a key press,
 * Chrome treats focus moved by script as keyboard focus.
 */
async function focusWithKeyboard(page: Page, control: Locator) {
  await page.keyboard.press("Shift");
  await control.focus();
  expect(await control.evaluate((element) => element.matches(":focus-visible"))).toBe(true);
  // The ring fades in; read it once it has settled.
  await control.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
}

/** The color of the 4px focus ring in the control's box-shadow, or null when it has none. */
function ringColor(control: Locator) {
  return control.evaluate((element) => {
    const layers = getComputedStyle(element).boxShadow.split(/,\s*(?![^()]*\))/);
    const ring = layers.map((layer) => /^(.*) 0px 0px 0px 4px$/.exec(layer)).find((match) => match !== null);
    return ring && ring[1] !== "rgba(0, 0, 0, 0)" ? ring[1] : null;
  });
}

/** The computed color of a Tailwind text color class, to compare with other computed colors. */
function textColorOf(page: Page, className: string) {
  return page.evaluate((name) => {
    const probe = document.createElement("span");
    probe.className = name;
    document.body.append(probe);
    const { color } = getComputedStyle(probe);
    probe.remove();
    return color;
  }, className);
}

test.describe("control fonts", () => {
  // An unlayered `font: inherit` in globals.css once beat every font class on these controls:
  // buttons and tabs took the body's 16px at weight 400, and inputs and selects took their label's 12px.
  test("Buttons, tabs, inputs and selects use their font classes", async ({ page }) => {
    await openCategory(page, "Sorting");
    const controls = page.getByRole("region", { name: "Sorting controls" });
    const tab = page.getByRole("navigation", { name: "Visualizer mode" }).getByRole("button", { name: "Compare", exact: true });

    // A medium Button: text-sm font-bold.
    expect(await fontOf(controls.getByRole("button", { name: "Start visualization" }))).toBe("14px 700");
    // A tab: text-sm font-extrabold, and text-xs from 1280px.
    expect(await fontOf(tab)).toBe("12px 800");
    // Inputs and selects are text-sm from 360px and text-xs below it, where long options fit only at 12px.
    // Their weight comes from the bold FormField label around them.
    const select = controls.getByRole("combobox", { name: "Sorting algorithm" });
    const input = controls.getByRole("spinbutton", { name: "Random values" });
    expect(await fontOf(select)).toBe("14px 700");
    expect(await fontOf(input)).toBe("14px 700");

    await page.setViewportSize({ width: 375, height: 800 });
    expect(await fontOf(tab)).toBe("14px 800");

    await page.setViewportSize({ width: 360, height: 800 });
    expect(await fontOf(select)).toBe("14px 700");
    expect(await fontOf(input)).toBe("14px 700");
    await page.setViewportSize({ width: 359, height: 800 });
    expect(await fontOf(select)).toBe("12px 700");
    expect(await fontOf(input)).toBe("12px 700");
  });

  test("a small Button uses its font classes", async ({ page }) => {
    await openCategory(page, "Graph / Pathfinding");
    await chooseCustomGraph(page);
    expect(await fontOf(page.getByRole("button", { name: "Add node" }))).toBe("14px 700");
  });

  test("Sudoku cells use the monospace font", async ({ page }) => {
    await openCategory(page, "Backtracking");
    await chooseBacktracking(page, "Sudoku Solver");
    const cell = page.getByRole("textbox", { name: "Sudoku row 1, column 1" });
    // font-mono text-lg font-black
    expect(await fontOf(cell)).toBe("18px 900");
    await expect(cell).toHaveCSS("font-family", /^ui-monospace/);
  });
});

test.describe("focus indicators", () => {
  test("Buttons, tabs, inputs and selects show their ring and no outline", async ({ page }) => {
    await openCategory(page, "Sorting");
    const controls = page.getByRole("region", { name: "Sorting controls" });
    const focusable = [
      controls.getByRole("button", { name: "Start visualization" }),
      controls.getByRole("button", { name: "Reset run" }),
      page.getByRole("navigation", { name: "Visualizer mode" }).getByRole("button", { name: "Compare", exact: true }),
      controls.getByRole("combobox", { name: "Sorting algorithm" }),
      controls.getByRole("spinbutton", { name: "Random values" }),
    ];

    const rings: Array<string | null> = [];
    for (const control of focusable) {
      await focusWithKeyboard(page, control);
      await expect(control).toHaveCSS("outline-style", "none");
      rings.push(await ringColor(control));
    }
    // They share one indigo ring. The secondary Button's slate-100 ring was close to invisible on
    // its own, once the global outline stopped drawing around it.
    expect(rings[0]).not.toBeNull();
    expect(rings).toEqual(focusable.map(() => rings[0]));
  });

  test("the Learning mode checkbox shows its indigo-600 outline", async ({ page }) => {
    await openCategory(page, "Sorting");
    const checkbox = page.getByRole("checkbox", { name: "Learning mode" });
    await focusWithKeyboard(page, checkbox);
    await expect(checkbox).toHaveCSS("outline-style", "solid");
    await expect(checkbox).toHaveCSS("outline-width", "2px");
    await expect(checkbox).toHaveCSS("outline-offset", "4px");
    await expect(checkbox).toHaveCSS("outline-color", await textColorOf(page, "text-indigo-600"));
  });

  test("controls without focus classes keep the base outline", async ({ page }) => {
    await openCategory(page, "Backtracking");
    await chooseBacktracking(page, "Sudoku Solver");
    for (const control of [page.getByRole("slider", { name: /Animation speed/ }), page.getByRole("textbox", { name: "Sudoku row 1, column 3" })]) {
      await focusWithKeyboard(page, control);
      await expect(control).toHaveCSS("outline-style", "solid");
      await expect(control).toHaveCSS("outline-width", "3px");
      await expect(control).toHaveCSS("outline-color", "rgba(99, 102, 241, 0.25)");
      await expect(control).toHaveCSS("outline-offset", "2px");
    }
  });
});

/**
 * Chrome draws a select's text 4px inside its padding and stops 12px short of the padding on the
 * other side, where the arrow sits.
 */
const SELECT_ARROW_ROOM = 16;

/**
 * No sideways page scroll, no clipped button or tab label, and room for every option of every select.
 * Linux draws text 6–9% wider than macOS, the most at 12px, so an option with little room to spare may
 * clip only in CI.
 */
async function expectControlsFit(page: Page, state: string) {
  await page.evaluate(() => document.fonts.ready);
  const problems = await page.evaluate((arrowRoom) => {
    const found: string[] = [];
    const isShown = (element: HTMLElement) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";

    const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    if (overflow > 0) found.push(`the page scrolls sideways by ${overflow}px`);

    for (const button of document.querySelectorAll("button")) {
      if (isShown(button) && button.scrollWidth > button.clientWidth) {
        found.push(`"${button.textContent}" is clipped: ${button.scrollWidth}px in ${button.clientWidth}px`);
      }
    }

    // A select's scrollWidth never exceeds its clientWidth, so measure its option labels instead.
    const context = document.createElement("canvas").getContext("2d") as CanvasRenderingContext2D;
    for (const select of document.querySelectorAll("select")) {
      if (!isShown(select)) continue;
      const style = getComputedStyle(select);
      context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const room = select.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight) - arrowRoom;
      for (const option of select.options) {
        const width = Math.ceil(context.measureText(option.text).width);
        if (width > room) found.push(`option "${option.text}" is clipped: ${width}px in ${room}px`);
      }
    }
    return found;
  }, SELECT_ARROW_ROOM);
  expect(problems, `controls that do not fit ${state}`).toEqual([]);
}

// 360px is the narrowest width with 14px inputs and selects, and leaves the least room for them.
const WIDTHS = [320, 360, 375, 1280];

/** Starts the default input and jumps to the last step, or runs the comparison. */
async function runToEnd(page: Page, category: string) {
  if (category === "Compare") {
    await page.getByRole("button", { name: "Run comparison" }).click();
    await expect(page.getByRole("heading", { name: "Comparison summary" })).toBeVisible();
    return;
  }
  await page.getByRole("button", { name: "Start visualization" }).click();
  const last = page.getByRole("button", { name: "Jump to last step" });
  await expect(last).toBeEnabled();
  await last.click();
  await expect(page.getByText(/^Step (\d+) \/ \1$/)).toBeVisible();
}

test.describe("controls fit", () => {
  for (const category of ["Sorting", "Compare", "Searching", "Graph / Pathfinding", "Dynamic Programming", "Backtracking", "Trees", "Hash Tables"]) {
    test(`${category} at ${WIDTHS.join(", ")}px, before and after a run`, async ({ page }) => {
      await openCategory(page, category);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 });
        await expectControlsFit(page, `at ${width}px before a run`);
        // The smoke suite scans every category at 1280px.
        if (width < 1280) await expectNoSeriousViolations(page, `at ${width}px before a run`);
      }

      await runToEnd(page, category);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 });
        await expectControlsFit(page, `at ${width}px after a run`);
        if (width < 1280) await expectNoSeriousViolations(page, `at ${width}px after a run`);
      }
    });
  }

  const editors: { name: string; open: (page: Page) => Promise<void> }[] = [
    { name: "the maze editor", open: (page) => openCategory(page, "Backtracking").then(() => chooseBacktracking(page, "Maze Solver")) },
    { name: "the Sudoku editor", open: (page) => openCategory(page, "Backtracking").then(() => chooseBacktracking(page, "Sudoku Solver")) },
    // Its validation message sits on rose-50, where rose-600 text failed color contrast.
    {
      name: "the empty custom graph editor",
      open: async (page) => {
        await openCategory(page, "Graph / Pathfinding");
        await chooseCustomGraph(page);
        await expect(page.getByText("Add at least one node before starting the visualization.")).toBeVisible();
      },
    },
    {
      name: "the custom graph editor with a node",
      open: async (page) => {
        await openCategory(page, "Graph / Pathfinding");
        await chooseCustomGraph(page);
        await addNode(page, "A");
      },
    },
  ];
  for (const editor of editors) {
    test(`${editor.name} at ${WIDTHS.join(", ")}px`, async ({ page }) => {
      await editor.open(page);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 });
        await expectControlsFit(page, `at ${width}px`);
        // The smoke suite does not open these editors.
        await expectNoSeriousViolations(page, `at ${width}px`);
      }
    });
  }
});
