import { test, expect } from "@playwright/test";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
const screenshots = path.resolve("..", "docs", "screenshots");
const testOrigin = new URL(process.env.FLUX_STUDIO_TEST_URL ?? "http://127.0.0.1:7863").origin;
test("рабочее пространство, галерея, модели, диагностика и две темы", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const outbound: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).origin !== testOrigin) outbound.push(r.url());
  });
  await page.request.post("/api/session", {
    headers: { "X-FLUX-Studio": "1" },
  });
  await page.request.patch("/api/settings", {
    headers: { "X-FLUX-Studio": "1" },
    data: { theme: "dark" },
  });
  await page.goto("/");
  await expect(page.getByText("На вашем Mac", { exact: true })).toBeVisible();
  await expect(page.locator(".result-image")).toBeVisible();
  await page
    .locator(".result-image")
    .evaluate((im: HTMLImageElement) => im.decode());
  await page.screenshot({ path: screenshots + "/generation-dark.png" });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Галерея", exact: true }).click();
  await expect(page.locator(".gallery-item").first()).toBeVisible();
  await page
    .getByRole("textbox", { name: "Поиск по промптам" })
    .fill("nonexistent-foo");
  await expect(
    page.getByText("Ничего не найдено", { exact: true }),
  ).toBeVisible();
  await page.getByRole("textbox", { name: "Поиск по промптам" }).fill("");
  await expect(page.locator(".gallery-item").first()).toBeVisible();
  await page.screenshot({ path: screenshots + "/gallery-dark.png" });
  await page.locator(".gallery-item").first().click({ button: "right" });
  await expect(
    page.getByRole("menu", { name: "Действия с изображением" }),
  ).toBeVisible();
  await expect(
    page.getByRole("menuitem", { name: "Открыть изображение" }),
  ).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(page.locator(".gallery-item").first()).toBeFocused();
  await page.locator(".gallery-item").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const previewURL = await page.locator(".preview-image").getAttribute("src");
  const download = page.waitForEvent("download");
  await page.keyboard.press("Meta+s");
  expect((await download).suggestedFilename()).toContain(
    previewURL!.split("/")[3],
  );
  await page.getByRole("button", { name: "Закрыть · Esc" }).press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Модели", exact: true }).click();
  await expect(page.locator(".model-row")).toHaveCount(4);
  await page.screenshot({ path: screenshots + "/models-dark.png" });
  await page.getByRole("button", { name: "Настройки", exact: true }).click();
  await page.getByLabel("Тема", { exact: true }).selectOption("light");
  await page
    .getByRole("button", { name: "Сохранить настройки", exact: true })
    .click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.screenshot({ path: screenshots + "/settings-light.png" });
  await page.getByRole("button", { name: "Генерация", exact: true }).click();
  await page.screenshot({ path: screenshots + "/generation-light.png" });
  await page
    .getByRole("button", { name: "Редактирование", exact: true })
    .click();
  const file = path.resolve("..", ".test-data", "real", "images");
  const fs = await import("node:fs/promises");
  const images = (await fs.readdir(file)).filter((x) => x.endsWith(".png"));
  await page
    .locator("input[type=file]")
    .setInputFiles(path.join(file, images[0]));
  await expect(page.locator(".input-tile")).toHaveCount(1);
  await page.screenshot({ path: screenshots + "/editor-light.png" });
  await page
    .getByRole("button", { name: "Удалить изображение 1", exact: true })
    .click();
  await expect(page.locator(".input-tile")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Диагностика", exact: true })
    .first()
    .click();
  await expect(page.getByText("Доступен", { exact: true })).toBeVisible({
    timeout: 20000,
  });
  await page.screenshot({ path: screenshots + "/diagnostics-light.png" });
  expect(errors).toEqual([]);
  expect(outbound).toEqual([]);
  const a11y = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    a11y.violations.map((v) => ({
      id: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
  ).toEqual([]);
});
test("адаптивность, фокус и шаблоны", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/");
  await expect(page.getByText("На вашем Mac", { exact: true })).toBeVisible();
  await page.getByLabel("Шаблон промпта").selectOption("Автомобили");
  await expect(page.getByLabel("Описание изображения")).toHaveValue(/BMW/);
  await page
    .getByRole("button", { name: "Скрыть параметры", exact: true })
    .click();
  await expect(page.locator(".inspector")).not.toBeVisible();
  await page
    .getByRole("button", { name: "Показать параметры", exact: true })
    .click();
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe(
    "BODY",
  );
  await page.screenshot({ path: screenshots + "/compact-1024.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({ path: screenshots + "/compact-390.png" });
});

test("реальная генерация через Cmd+Enter, SSE и отмена очереди", async ({
  page,
}) => {
  test.setTimeout(180000);
  await page.goto("/");
  await expect(page.getByText("На вашем Mac", { exact: true })).toBeVisible();
  const prompt =
    "A small wooden cabin by a lake at dawn, architectural photography";
  await page.getByLabel("Описание изображения", { exact: true }).fill(prompt);
  const response = page.waitForResponse(
    (r) => r.url().endsWith("/api/generate") && r.request().method() === "POST",
  );
  await page.keyboard.press("Meta+Enter");
  const job = await (await response).json();
  await expect(
    page.getByRole("button", { name: "Отменить задачу", exact: true }),
  ).toBeVisible();
  await expect
    .poll(
      async () => {
        const r = await page.request.get("/api/jobs/" + job.id);
        return (await r.json()).status;
      },
      { timeout: 130000, intervals: [2000] },
    )
    .toBe("COMPLETED");
  await expect(page.locator(".result-image")).toHaveAttribute("alt", prompt);
  await page
    .locator(".result-image")
    .evaluate((im: HTMLImageElement) => im.decode());
  await page.screenshot({ path: screenshots + "/generated-through-ui.png" });
  const next = page.waitForResponse(
    (r) => r.url().endsWith("/api/generate") && r.request().method() === "POST",
  );
  await page.keyboard.press("Meta+Enter");
  const cancelled = await (await next).json();
  await page
    .getByRole("button", { name: "Отменить задачу", exact: true })
    .click();
  await expect
    .poll(async () => {
      const r = await page.request.get("/api/jobs/" + cancelled.id);
      return (await r.json()).status;
    })
    .toBe("CANCELLED");
});
