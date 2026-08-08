import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("starts dark and persists a light-theme choice without URL state", async ({
  page,
}) => {
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const originalUrl = page.url();

  await page.locator("summary", { hasText: "Settings and calculation details" }).click();
  await page.getByRole("checkbox", { name: "Light theme" }).check();

  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(page.url()).toBe(originalUrl);

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("selects a route by keyboard and replaces URL state", async ({ page }) => {
  const initialHistoryLength = await page.evaluate(() => history.length);
  const destination = page.getByRole("combobox", { name: "To" });

  await destination.fill("Jupiter");
  await destination.press("Enter");

  await expect(destination).toHaveValue("Jupiter");
  await expect(page).toHaveURL(/to=jupiter/);
  expect(await page.evaluate(() => history.length)).toBe(initialHistoryLength);
});

test("uses the focused endpoint for labeled map selection and supports Pluto", async ({
  page,
}) => {
  await page.getByRole("combobox", { name: "From" }).focus();
  await page.getByRole("button", { name: "Select Venus" }).click();
  await expect(page.getByRole("combobox", { name: "From" })).toHaveValue(
    "Venus",
  );

  await page.getByRole("combobox", { name: "To" }).focus();
  await page.getByRole("button", { name: "Select Pluto" }).click();
  await expect(page.getByRole("combobox", { name: "To" })).toHaveValue("Pluto");
  await expect(page).toHaveURL(/from=venus/);
  await expect(page).toHaveURL(/to=pluto/);
});

test("swaps endpoints atomically", async ({ page }) => {
  await page.goto("/?from=venus&to=pluto&year=2032&month=9&model=lambert-bary100k-v1");

  await page.getByRole("button", { name: "Swap departure and destination" }).click();

  await expect(page.getByRole("combobox", { name: "From" })).toHaveValue("Pluto");
  await expect(page.getByRole("combobox", { name: "To" })).toHaveValue("Venus");
  await expect(page).toHaveURL(/from=pluto/);
  await expect(page).toHaveURL(/to=venus/);
});

test("keeps month dropdown and slider synchronized with one URL update", async ({
  page,
}) => {
  const dropdown = page.getByRole("combobox", { name: "Month" });
  const slider = page.getByRole("slider", { name: "Month slider" });

  await dropdown.selectOption("12");
  await expect(slider).toHaveValue("12");
  await expect(page.getByTestId("month-name")).toHaveText("December");
  await expect(page).toHaveURL(/month=12/);

  await slider.fill("3");
  await expect(dropdown).toHaveValue("3");
  await expect(page.getByTestId("month-name")).toHaveText("March");
  await expect(page).toHaveURL(/month=3/);
});

test("normalizes an omitted day and reports invalid shared settings", async ({
  page,
}) => {
  await page.goto("/?year=2031&month=2&day=29&model=lambert-bary100k-v1");

  await expect(page.getByRole("spinbutton", { name: "Day" })).toHaveValue("15");
  await expect(page.getByRole("status")).toContainText(
    "Some shared settings were invalid",
  );
});

test("keeps essential controls usable in a narrow viewport", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.reload();

  const fromBox = await page.getByRole("combobox", { name: "From" }).boundingBox();
  const result = await page.getByTestId("result-card").boundingBox();
  const map = await page.getByTestId("solar-system-view").boundingBox();

  expect(fromBox).not.toBeNull();
  expect(result).not.toBeNull();
  expect(map).not.toBeNull();
  expect(result!.y).toBeGreaterThan(fromBox!.y);
  expect(map!.y).toBeGreaterThan(result!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});
