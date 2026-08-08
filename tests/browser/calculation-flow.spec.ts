import { expect, test } from "@playwright/test";

const referenceUrl = "/?from=earth&to=mars&year=2030&month=1&day=15&maxDays=720&model=lambert-bary100k-v1";

test("keeps the settled result stale until a changed calculation finishes", async ({ page }) => {
  await page.goto(referenceUrl);
  await expect(page.getByTestId("calculated-value")).toHaveText("16.62 km/s", { timeout: 15_000 });
  await page.getByRole("combobox", { name: "To" }).fill("Venus");
  await page.getByRole("combobox", { name: "To" }).press("Enter");
  await expect(page.getByTestId("result-card")).toContainText("stale", { timeout: 2_000 });
  await expect(page.getByTestId("result-card")).toContainText("Earth to Venus", { timeout: 15_000 });
  await expect(page.getByTestId("result-card")).not.toContainText("stale");
});

test("shows low-delta-v and best-case choices from restored URL state", async ({ page }) => {
  await page.goto(`${referenceUrl}&planeChange=0&lowDeltaV=1&precision=extended`);
  const result = page.getByTestId("result-card");
  await expect(result).toContainText("Minimum transfer statistics", { timeout: 15_000 });
  await expect(result).toContainText("Optimistic best-case alignment");
  await expect(page.getByTestId("calculated-value")).toHaveText(/\d+\.\d{4} km\/s/);
});

test("runs the manual 365-day search and applies its date only on request", async ({ page }) => {
  await page.goto(referenceUrl);
  await expect(page.getByTestId("calculated-value")).toBeVisible({ timeout: 15_000 });
  const originalUrl = page.url();
  await page.getByRole("button", { name: "Find best day in next 365 days" }).click();
  await expect(page.getByText("Best candidate:")).toBeVisible({ timeout: 15_000 });
  expect(page.url()).toBe(originalUrl);
  await page.getByRole("button", { name: "Use this date" }).click();
  await expect(page).toHaveURL(/year=2030/);
  await expect(page).toHaveURL(/month=12/);
  await expect(page).toHaveURL(/day=27/);
});

test("shows a retryable plain-language load error", async ({ page }) => {
  await page.route("**/ephemeris/manifest.json", (route) => route.fulfill({ status: 503, body: "unavailable" }));
  await page.goto(referenceUrl);
  await expect(page.getByRole("status")).toContainText("Calculation error", { timeout: 10_000 });
  await expect(page.getByTestId("result-card")).toContainText("Calculation unavailable");
  await expect(page.getByRole("button", { name: "Retry calculation" })).toBeVisible();
  await page.unroute("**/ephemeris/manifest.json");
  await page.getByRole("button", { name: "Retry calculation" }).click();
  await expect(page.getByTestId("calculated-value")).toBeVisible({ timeout: 15_000 });
});

test("renders assumptions, branch, data version, and Hohmann opportunity details", async ({ page }) => {
  await page.goto(referenceUrl);
  await expect(page.getByTestId("calculated-value")).toBeVisible({ timeout: 15_000 });
  await page.locator("summary", { hasText: "Settings and calculation details" }).click();
  const details = page.locator("#calculation-details");
  await expect(details).toContainText("lambert-bary100k-v1");
  await expect(details).toContainText("de442-browser-v1");
  await expect(details).toContainText("Zero-revolution prograde");
  await expect(details).toContainText("Next idealized Hohmann opportunity");
});

test("cancels a manual search when calculation inputs change", async ({ page }) => {
  await page.goto(referenceUrl);
  await expect(page.getByTestId("calculated-value")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Find best day in next 365 days" }).click();
  await expect(page.getByRole("status")).toContainText("Searching departure dates");
  await page.getByRole("combobox", { name: "To" }).fill("Venus");
  await page.getByRole("combobox", { name: "To" }).press("Enter");
  await expect(page.getByTestId("result-card")).toContainText("Earth to Venus", { timeout: 15_000 });
  await expect(page.getByText("Best candidate:")).toHaveCount(0);
});

test("maintains readable theme contrast and reduced-motion calculation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(referenceUrl);
  await expect(page.getByTestId("calculated-value")).toBeVisible({ timeout: 15_000 });
  expect(await page.evaluate(textContrast)).toBeGreaterThanOrEqual(4.5);
  await page.locator("summary", { hasText: "Settings and calculation details" }).click();
  await page.getByRole("checkbox", { name: "Light theme" }).check();
  expect(await page.evaluate(textContrast)).toBeGreaterThanOrEqual(4.5);
  await expect(page.locator("canvas.transfer-canvas")).toBeVisible();
});

test("remains usable in Chromium forced-colors mode", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto(referenceUrl);
  await expect(page.getByTestId("calculated-value")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("combobox", { name: "From" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "To" })).toBeVisible();
  await expect(page.getByTestId("orbit-text-summary")).toContainText("Earth");
  expect(await page.evaluate(() => matchMedia("(forced-colors: active)").matches)).toBe(true);
});

test("shows progress and completes when ephemeris loading is slow", async ({ page }) => {
  await page.route("**/ephemeris/*.bin", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.continue();
  });
  await page.goto(referenceUrl);
  await expect(page.getByRole("status")).toContainText(/Loading.*calculating/i);
  await expect(page.getByTestId("calculated-value")).toHaveText("16.62 km/s", { timeout: 15_000 });
});

test("applies a custom maximum duration and exposes it in URL and details", async ({ page }) => {
  await page.goto(referenceUrl);
  await expect(page.getByTestId("calculated-value")).toBeVisible({ timeout: 15_000 });
  await page.locator("summary", { hasText: "Settings and calculation details" }).click();
  const maximum = page.getByRole("spinbutton", { name: "Maximum transfer duration" });
  await maximum.fill("300");
  await maximum.press("Enter");
  await maximum.blur();
  await expect(page).toHaveURL(/maxDays=300/);
  await expect(page.locator("#calculation-details")).toContainText("300.000 days", { timeout: 15_000 });
});

test("updates ephemeris-derived body anchors when the departure month changes", async ({ page }) => {
  await page.goto(referenceUrl);
  const earth = page.getByRole("button", { name: "Select Earth" });
  await expect(page.getByTestId("orbit-text-summary")).toContainText("Earth", { timeout: 15_000 });
  const before = await earth.getAttribute("style");
  await page.getByRole("combobox", { name: "Month" }).selectOption("2");
  await expect(page.getByRole("status")).toContainText("Transfer calculation complete", { timeout: 15_000 });
  await expect.poll(() => earth.getAttribute("style")).not.toBe(before);
});

test("has named interactive controls and unique element identifiers", async ({ page }) => {
  await page.goto(referenceUrl);
  await expect(page.getByTestId("calculated-value")).toBeVisible({ timeout: 15_000 });
  const audit = await page.evaluate(() => {
    const ids = [...document.querySelectorAll<HTMLElement>("[id]")].map((element) => element.id);
    const duplicateIds = ids.filter((id, index) => ids.indexOf(id) !== index);
    const unnamed = [...document.querySelectorAll<HTMLElement>("button,input,select,summary")]
      .filter((element) => {
        const labelledBy = element.getAttribute("aria-labelledby");
        const labelledText = labelledBy
          ? labelledBy.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ")
          : "";
        return !(
          element.getAttribute("aria-label")
          || labelledText.trim()
          || element.closest("label")?.textContent?.trim()
          || element.textContent?.trim()
          || element.getAttribute("title")
        );
      })
      .map((element) => element.outerHTML);
    return { duplicateIds, unnamed };
  });
  expect(audit).toEqual({ duplicateIds: [], unnamed: [] });
});

function textContrast(): number {
  const parse = (value: string): [number, number, number] => {
    const components = value.match(/[\d.]+/g)?.slice(0, 3).map(Number) ?? [];
    return [components[0] ?? 0, components[1] ?? 0, components[2] ?? 0];
  };
  const luminance = (rgb: [number, number, number]): number => {
    const channels = rgb.map((channel) => {
      const value = channel / 255;
      return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
  };
  const style = getComputedStyle(document.body);
  const foreground = luminance(parse(style.color));
  const background = luminance(parse(style.backgroundColor));
  return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
}
