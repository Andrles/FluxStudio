import { chromium } from "../frontend/node_modules/playwright/index.mjs";
import AxeBuilder from "../frontend/node_modules/@axe-core/playwright/dist/index.mjs";
import fs from "node:fs/promises";
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const context = await browser.newContext({
  viewport: { width: 1512, height: 900 },
  reducedMotion: "reduce",
});
const page = await context.newPage();
const baseURL = process.env.FLUX_STUDIO_TEST_URL ?? "http://127.0.0.1:7863";
await page.request.post(baseURL + "/api/session", {
  headers: { "X-FLUX-Studio": "1" },
});
const report = [];
for (const theme of ["dark", "light"]) {
  await page.request.patch(baseURL + "/api/settings", {
    headers: { "X-FLUX-Studio": "1" },
    data: { theme },
  });
  await page.goto(baseURL);
  await page.getByText("На вашем Mac", { exact: true }).waitFor();
  for (const name of [
    "Генерация",
    "Редактирование",
    "Галерея",
    "Модели",
    "Настройки",
    "Диагностика",
  ]) {
    await page
      .getByRole("navigation")
      .getByRole("button", { name, exact: true })
      .click();
    if (name === "Диагностика")
      await page.getByText("Доступен", { exact: true }).waitFor();
    if (name === "Галерея")
      await page.locator(".gallery-item").first().waitFor();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    report.push({
      theme,
      page: name,
      violations: results.violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => ({
          target: n.target,
          summary: n.failureSummary,
        })),
      })),
    });
  }
}
await fs.writeFile(
  new URL("../docs/accessibility-results.json", import.meta.url),
  JSON.stringify(report, null, 2),
);
await browser.close();
const problems = report.filter((r) => r.violations.length);
console.log(JSON.stringify(problems, null, 2));
if (problems.length) process.exitCode = 1;
