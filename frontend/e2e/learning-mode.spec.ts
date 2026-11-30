import { expect, test as base, type Page } from "@playwright/test";

// Fails a test on any uncaught exception or console error, such as a failed request.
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

// Each category's algorithm select. The test reads its options, so a new
// algorithm is covered as soon as it is in the catalog.
const categories = [
  ["Sorting", "Sorting algorithm"],
  ["Searching", "Searching algorithm"],
  ["Graph / Pathfinding", "Algorithm"],
  ["Dynamic Programming", "Dynamic programming algorithm"],
  ["Backtracking", "Backtracking algorithm"],
  ["Trees", "Tree algorithm"],
  ["Hash Tables", "Hash table operation"],
] as const;

async function openCategory(page: Page, name: string) {
  await page.goto("/");
  const tab = page.getByRole("navigation", { name: "Visualizer mode" }).getByRole("button", { name, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute("aria-current", "page");
}

// Unit tests mock the API, so this is where the learning context each visualizer
// builds from a real response (graph edges, A* heuristics, a DP table's input) is checked.
test.describe("learning mode", () => {
  for (const [category, selectLabel] of categories) {
    test(`asks a question for every ${category} algorithm on its default input`, async ({ page }) => {
      // Autoplay reaches the first checkpoint of each algorithm in turn.
      test.setTimeout(120_000);
      await openCategory(page, category);
      const select = page.getByRole("combobox", { name: selectLabel, exact: true });
      const algorithms = await select.locator("option").evaluateAll((options) =>
        options.map((option) => (option as HTMLOptionElement).value));
      expect(algorithms.length).toBeGreaterThan(0);

      for (const algorithm of algorithms) {
        await test.step(algorithm, async () => {
          await openCategory(page, category);
          await select.selectOption(algorithm);
          await page.getByRole("checkbox", { name: "Learning mode" }).check();
          await page.getByRole("button", { name: "Start visualization" }).click();

          await expect(page.getByRole("heading", { name: "What happens next?" })).toBeVisible({ timeout: 20_000 });
          await page.getByRole("radio").first().check();
          await page.getByRole("button", { name: "Submit answer" }).click();
          await expect(page.getByText(/^Correct answer: /)).toBeVisible();
          await page.getByRole("button", { name: "Continue" }).click();
        });
      }
    });
  }
});
