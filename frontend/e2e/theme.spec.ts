import { expect, test as base, type Page } from "@playwright/test";

// Fails a test on any uncaught exception or console error, such as a hydration mismatch.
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

const switcher = (page: Page) => page.getByRole("group", { name: "Color theme" });
const html = (page: Page) => page.locator("html");
/** The page background, which the theme sets. */
const pageBackground = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);

test("follows the system theme until a theme is chosen", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expect(switcher(page).getByRole("button", { name: "System" })).toHaveAttribute("aria-pressed", "true");
  await expect(html(page)).toHaveAttribute("data-theme", "dark");

  await page.emulateMedia({ colorScheme: "light" });
  await expect(html(page)).toHaveAttribute("data-theme", "light");

  await switcher(page).getByRole("button", { name: "Dark" }).click();
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  await expect(switcher(page).getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");
  await expect(switcher(page).getByRole("button", { name: "System" })).toHaveAttribute("aria-pressed", "false");
  // A chosen theme no longer follows the system.
  await page.emulateMedia({ colorScheme: "dark" });
  await page.emulateMedia({ colorScheme: "light" });
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
});

test("shows a remembered theme before the page hydrates", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const lightBackground = await pageBackground(page);
  await switcher(page).getByRole("button", { name: "Dark" }).click();
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  const darkBackground = await pageBackground(page);
  expect(darkBackground).not.toBe(lightBackground);

  // Hold back the bundle, so only the server's HTML and the head script run.
  await page.route("**/_next/static/chunks/*.js", () => undefined);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  expect(await pageBackground(page)).toBe(darkBackground);
});

test("keeps the switcher's chosen state and the theme in step across tabs", async ({ context, page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const other = await context.newPage();
  await other.emulateMedia({ colorScheme: "light" });
  await other.goto("/");
  await expect(html(other)).toHaveAttribute("data-theme", "light");

  await switcher(page).getByRole("button", { name: "Dark" }).click();
  await expect(html(other)).toHaveAttribute("data-theme", "dark");
  await expect(switcher(other).getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");

  await switcher(other).getByRole("button", { name: "System" }).click();
  await expect(html(page)).toHaveAttribute("data-theme", "light");
  await expect(switcher(page).getByRole("button", { name: "System" })).toHaveAttribute("aria-pressed", "true");
});
