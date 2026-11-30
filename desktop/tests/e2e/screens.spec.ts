import { test, expect } from "@playwright/test";
const routes = [
  ["01", "/overview", "Обзор портфеля"],
  ["02", "/assistant", "AI-ассистент"],
  ["03", "/portfolio", "Портфель"],
  ["04", "/securities/YDEX", "Яндекс"],
  ["05", "/operations/new", "Новая операция"],
  ["06", "/operations", "Журнал операций"],
  ["07", "/accounts", "Счета"],
  ["08", "/goals", "Цели и ребалансировка"],
  ["09", "/risk-profile", "Риск-профиль"],
  ["10", "/diary", "Дневник инвестора"],
  ["11", "/notifications", "Уведомления"],
  ["12", "/settings", "Настройки"],
  ["13", "/profile", "Профиль"],
  ["14", "/plans", "Тарифы"],
  ["15", "/login", "Вход в аккаунт"],
  ["16", "/register", "Создать аккаунт"],
];
for (const theme of ["light", "dark"])
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
  ])
    test(`${theme} ${viewport.width} — все экраны`, async ({ page }) => {
      await page.setViewportSize(viewport);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.addInitScript(
        ({ theme }) => {
          sessionStorage.setItem("arcwise-preview", "true");
          localStorage.setItem("arcwise-theme", theme);
        },
        { theme },
      );
      for (const [number, route, title] of routes) {
        await page.goto(route);
        await expect(
          page.getByRole("heading", { name: title, exact: true }),
        ).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        if (Number(number) < 15) {
          await expect(
            page.getByRole("navigation").getByText("Профиль", { exact: true }),
          ).toBeVisible();
          const frame = await page.locator(".app-container").boundingBox();
          const main = await page.locator(".main").boundingBox();
          const sidebar = await page.locator(".sidebar").boundingBox();
          expect(sidebar!.width).toBe(234);
          expect(frame!.width).toBeLessThanOrEqual(1440);
          expect(
            Math.abs(frame!.x + frame!.width / 2 - (main!.x + main!.width / 2)),
          ).toBeLessThan(1);
          expect(
            await page
              .locator(".main")
              .evaluate((el) => getComputedStyle(el).minWidth),
          ).toBe("0px");
        }
        await expect
          .poll(() =>
            page.evaluate(
              () => document.documentElement.scrollWidth <= window.innerWidth,
            ),
          )
          .toBe(true);
        await page.screenshot({
          path: `output/screenshots/${theme}/${viewport.width}x${viewport.height}/${number}.png`,
          fullPage: true,
        });
      }
      expect(errors).toEqual([]);
    });
