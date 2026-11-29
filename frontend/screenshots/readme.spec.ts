import path from "node:path";

import { expect, test, type Locator, type Page } from "@playwright/test";

// Retakes the screenshots in docs/images that the root README shows. Run with
// `npm run screenshots`; each test overwrites one image, and a failed test leaves its image as it was.

const IMAGES = path.resolve(__dirname, "../../docs/images");

/** Waits for color fades and other transitions, so no image catches a blend. */
async function settle(page: Page) {
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => undefined))),
  );
}

async function openCategory(page: Page, name: string) {
  await page.goto("/");
  const tab = page.getByRole("navigation", { name: "Visualizer mode" }).getByRole("button", { name, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-current", "page");
  // The overview comes from GET /algorithms, so the page has its data once it shows.
  await expect(page.getByRole("heading", { name: "Algorithm overview" }).or(page.getByRole("heading", { name: "Ready to compare" }))).toBeVisible();
}

async function choose(page: Page, label: string, option: string) {
  await page.getByRole("combobox", { name: label, exact: true }).selectOption({ label: option });
}

function stepSlider(page: Page) {
  return page.getByRole("slider", { name: /Choose a step/ });
}

/** Starts a run with the current input and waits for its steps. */
async function start(page: Page) {
  await page.getByRole("button", { name: "Start visualization" }).click();
  await expect(stepSlider(page)).not.toHaveAttribute("aria-valuetext", "No steps loaded");
}

async function lastStep(page: Page) {
  return Number(await stepSlider(page).getAttribute("max"));
}

/** Moves to a step, which also pauses playback. */
async function seek(page: Page, index: number) {
  await stepSlider(page).fill(String(index));
  await settle(page);
}

/**
 * Moves to the nth step, counting from 0, whose description matches the pattern. With
 * `nth = -1` it moves to the last match.
 */
async function seekToStep(page: Page, panel: string, pattern: RegExp, nth = 0) {
  const description = visualization(page, panel).locator("p").first();
  const matches: number[] = [];
  const last = await lastStep(page);
  for (let index = 0; index <= last && (nth === -1 || matches.length <= nth); index += 1) {
    await stepSlider(page).fill(String(index));
    if (pattern.test((await description.textContent()) ?? "")) matches.push(index);
  }
  const index = nth === -1 ? matches.at(-1) : matches[nth];
  expect(index, `a step of ${panel} that matches ${pattern}`).toBeDefined();
  await seek(page, index!);
}

const visualization = (page: Page, title: string) => page.getByRole("region", { name: title, exact: true });
const pseudocode = (page: Page) => page.getByRole("region", { name: "Pseudocode", exact: true });
/** The card around an element. */
const card = (locator: Locator) => locator.locator("xpath=ancestor::*[contains(@class, 'rounded-2xl')][1]");

/**
 * Saves the page's full width, from the top of the highest element to the bottom of the lowest.
 * A visualization panel stretches to the height of the rail beside it, so by default an element
 * ends at its lowest text or drawing; with `whole` it ends at its own border.
 */
async function shoot(page: Page, name: string, elements: Locator[], { padTop = 20, whole = false } = {}) {
  await settle(page);
  const boxes = [];
  for (const element of elements) {
    boxes.push(
      await element.evaluate((node, whole) => {
        const rect = node.getBoundingClientRect();
        const leaves = [...node.querySelectorAll("*")].filter(
          (child) => child instanceof SVGSVGElement || (!(child instanceof SVGElement) && child.children.length === 0),
        );
        const bottoms = leaves.map((child) => child.getBoundingClientRect()).filter((box) => box.height > 0).map((box) => box.bottom);
        const bottom = whole ? rect.bottom : Math.max(rect.top, ...bottoms);
        return { top: rect.top + window.scrollY, bottom: bottom + window.scrollY };
      }, whole),
    );
  }
  const top = Math.max(0, Math.min(...boxes.map((box) => box.top)) - padTop);
  const bottom = Math.max(...boxes.map((box) => box.bottom)) + 20;
  await page.screenshot({
    path: path.join(IMAGES, `${name}.png`),
    fullPage: true,
    clip: { x: 0, y: top, width: page.viewportSize()!.width, height: bottom - top },
  });
}

test("overview: Insertion Sort mid-run", async ({ page }) => {
  await openCategory(page, "Sorting");
  await choose(page, "Sorting algorithm", "Insertion Sort");
  await start(page);
  await seek(page, 30);
  await shoot(page, "algorithm-visualizer-overview", [page.getByRole("navigation", { name: "Visualizer mode" }), visualization(page, "Insertion Sort")]);
});

test("Learning mode: an answered Binary Search question", async ({ page }) => {
  await openCategory(page, "Searching");
  await choose(page, "Searching algorithm", "Binary Search");
  await page.getByRole("checkbox", { name: "Learning mode" }).check();
  // The run plays on start and stops before its first checkpoint.
  await start(page);
  await expect(page.getByText("What happens next?")).toBeVisible();
  await page.getByRole("radio", { name: "Check a midpoint in the right half" }).check();
  await page.getByRole("button", { name: "Submit answer" }).click();
  await expect(page.getByText("Correct!")).toBeVisible();
  await shoot(page, "learning-mode", [page.getByRole("region", { name: "Learning mode" }), visualization(page, "Binary Search")]);
});

test("Compare: four sorting algorithms", async ({ page }) => {
  await openCategory(page, "Compare");
  await page.getByRole("checkbox", { name: "Selection Sort" }).uncheck();
  await page.getByRole("checkbox", { name: "Merge Sort" }).check();
  await page.getByRole("checkbox", { name: "Quick Sort" }).check();
  await page.getByRole("button", { name: "Run comparison" }).click();
  const summary = page.getByRole("heading", { name: "Comparison summary" });
  await expect(summary).toBeVisible();
  await shoot(page, "sorting-comparison", [page.getByRole("checkbox", { name: "Bubble Sort" }), card(summary), card(page.getByRole("img", { name: "Step count chart" }))], { padTop: 64, whole: true });
});

test("Graph: Dijkstra on the weighted graph", async ({ page }) => {
  await openCategory(page, "Graph / Pathfinding");
  await choose(page, "Graph", "Weighted graph");
  await choose(page, "Algorithm", "Dijkstra's Algorithm");
  await start(page);
  await seekToStep(page, "Dijkstra's Algorithm", /^Update distance/, 3);
  await shoot(page, "graph-visualization", [visualization(page, "Dijkstra's Algorithm"), pseudocode(page)]);
});

test("Graph: the custom graph editor", async ({ page }) => {
  await openCategory(page, "Graph / Pathfinding");
  // An MST algorithm shows the editor's note that it always runs undirected.
  await choose(page, "Algorithm", "Prim's Minimum Spanning Tree");
  await choose(page, "Graph", "Custom graph");
  const graph = {
    nodes: [
      { id: "S", x: 70, y: 200 }, { id: "A", x: 200, y: 80 }, { id: "B", x: 200, y: 320 }, { id: "C", x: 350, y: 200 },
      { id: "D", x: 480, y: 80 }, { id: "E", x: 480, y: 320 }, { id: "T", x: 600, y: 200 },
    ],
    edges: [
      { source: "S", target: "A", weight: 3 }, { source: "S", target: "B", weight: 6 }, { source: "A", target: "C", weight: 2 },
      { source: "B", target: "C", weight: 1 }, { source: "A", target: "D", weight: 7 }, { source: "C", target: "D", weight: 3 },
      { source: "C", target: "E", weight: 4 }, { source: "B", target: "E", weight: 8 }, { source: "D", target: "T", weight: 2 },
      { source: "E", target: "T", weight: 5 },
    ],
    directed: false,
    start: "S",
    target: "T",
  };
  const json = page.getByRole("textbox", { name: "Import JSON" });
  await json.fill(JSON.stringify(graph));
  await page.getByRole("button", { name: "Load JSON" }).click();
  await expect(page.getByText("Graph JSON loaded.")).toBeVisible();
  // An empty box shows the format as its placeholder.
  await json.fill("");
  await shoot(page, "graph-editor", [card(page.getByRole("heading", { name: "Custom graph editor" }))], { whole: true });
});

test("Trees: an AVL imbalance", async ({ page }) => {
  await openCategory(page, "Trees");
  await choose(page, "Tree algorithm", "AVL Tree Insert");
  await start(page);
  await seekToStep(page, "AVL Tree Insert", /rotat/i);
  await shoot(page, "trees-avl-rotation", [visualization(page, "AVL Tree Insert"), pseudocode(page)]);
});

test("Hash Tables: a linear probe that wraps around", async ({ page }) => {
  await openCategory(page, "Hash Tables");
  await choose(page, "Hash table operation", "Insert - Linear Probing");
  await page.getByRole("textbox", { name: "Values" }).fill("12, 22, 5, 32, 15, 9, 25, 19");
  await start(page);
  // 19 hashes to slot 9, which 9 holds, so the probe wraps to slot 0.
  await seekToStep(page, "Insert - Linear Probing", /^Probe slot 0/, -1);
  await shoot(page, "hash-table-probing", [visualization(page, "Insert - Linear Probing"), pseudocode(page)]);
});

test("Dynamic Programming: Longest Common Subsequence", async ({ page }) => {
  await openCategory(page, "Dynamic Programming");
  await choose(page, "Dynamic programming algorithm", "Longest Common Subsequence");
  await start(page);
  await seek(page, Math.round((await lastStep(page)) * 0.6));
  await shoot(page, "dynamic-programming", [visualization(page, "Longest Common Subsequence"), pseudocode(page)]);
});

test("Backtracking: Sudoku conflicts", async ({ page }) => {
  await openCategory(page, "Backtracking");
  await choose(page, "Backtracking algorithm", "Sudoku Solver");
  await start(page);
  await seek(page, Math.round((await lastStep(page)) * 0.4));
  await shoot(page, "backtracking-visualization", [visualization(page, "Sudoku Solver"), pseudocode(page)]);
});
