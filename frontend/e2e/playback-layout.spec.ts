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
  await page.evaluate(() =>
    Promise.all(
      document.getAnimations().filter((animation) => animation instanceof CSSTransition).map((animation) => animation.finished),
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

/**
 * Checks the five step buttons in one play-button state: readable labels, 44px targets, nothing
 * clipped, no sideways scroll, and a visual order that matches the DOM order, which Tab follows.
 */
async function expectReadableButtons(page: Page, row: Locator, state: string) {
  // Offsets ignore the hover lift, so a button the pointer just left does not read as a row above.
  const buttons = await row.getByRole("button").evaluateAll((elements) =>
    (elements as HTMLElement[]).map((element) => ({
      label: element.textContent ?? "",
      fontSize: Number.parseFloat(getComputedStyle(element).fontSize),
      top: element.offsetTop,
      left: element.offsetLeft,
      height: element.offsetHeight,
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    })),
  );
  expect(buttons, state).toHaveLength(5);

  for (const button of buttons) {
    expect(button.fontSize, `"${button.label}" font size ${state}`).toBeGreaterThanOrEqual(12);
    expect(button.height, `"${button.label}" height ${state}`).toBeGreaterThanOrEqual(44);
    expect(button.scrollWidth, `"${button.label}" is clipped ${state}`).toBeLessThanOrEqual(button.clientWidth);
  }
  for (const [index, button] of buttons.entries()) {
    if (index === 0) continue;
    const previous = buttons[index - 1];
    const sameRow = Math.abs(button.top - previous.top) < 1;
    expect(sameRow ? button.left > previous.left : button.top > previous.top, `"${button.label}" follows "${previous.label}" ${state}`).toBe(true);
  }

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `horizontal scroll ${state}`).toBeLessThanOrEqual(0);
}

for (const width of [320, 375, 639]) {
  test.describe(`playback buttons at ${width}px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test("keep 12px labels that fit, in reading order, through Resume and Replay", async ({ page }) => {
      await page.goto("/");
      const row = page.getByRole("region", { name: "Sorting controls" }).getByLabel("Step navigation controls");
      const play = row.getByRole("button").nth(2);
      await expect(play).toHaveText("Play");
      await expectReadableButtons(page, row, `at ${width}px before a run`);

      await page.getByRole("button", { name: "Start visualization" }).click();
      await row.getByRole("button", { name: "Pause playback" }).click();
      // One step on, so a pause on the first step still shows Resume, the widest label.
      await row.getByRole("button", { name: "Next step" }).click();
      await expect(play).toHaveText("Resume");
      await expect(play).toHaveAccessibleName("Resume playback");
      await expectReadableButtons(page, row, `at ${width}px when paused`);
      await expectNoSeriousViolations(page, `at ${width}px when paused`);

      await row.getByRole("button", { name: "Jump to last step" }).click();
      await expect(play).toHaveText("Replay");
      await expect(play).toHaveAccessibleName("Replay loaded steps");
      await expectReadableButtons(page, row, `at ${width}px at the end of the run`);
      await expectNoSeriousViolations(page, `at ${width}px at the end of the run`);
    });
  });
}
