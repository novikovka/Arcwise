import { test, expect } from "@playwright/test";
for (const theme of ["light", "dark"])
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
  ]) {
    test(`${theme} ${viewport.width} — валюта, граммы, ЦФА, ПДС: создание, операции, оценка и сохранение`, async ({
      page,
    }) => {
      page.setDefaultTimeout(10000);
      await page.setViewportSize(viewport);
      await page.addInitScript((theme) => {
        sessionStorage.setItem("arcwise-preview", "true");
        localStorage.setItem("arcwise-theme", theme);
      }, theme);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      async function noOverflow() {
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        ).toBe(true);
      }
      async function create(type: string, name: string) {
        await page.goto("/accounts");
        await page
          .getByRole("button", { name: "Добавить счёт", exact: true })
          .click();
        const f = page.locator(".new-account");
        await f.getByLabel("Название", { exact: true }).fill(name);
        await f
          .getByLabel("Брокер / банк / НПФ", { exact: true })
          .fill(
            type === "smart"
              ? "Т-Инвестиции"
              : type === "pds"
                ? "Тестовый НПФ"
                : "Тестовый банк",
          );
        await f.getByLabel("Тип счёта", { exact: true }).selectOption(type);
        if (type === "currency")
          await f.getByLabel("Валюта счёта").selectOption("USD");
        if (type === "metal")
          await f.getByLabel("Металл", { exact: true }).selectOption("XAU");
        await f
          .getByRole("button", { name: "Создать счёт", exact: true })
          .click();
        await expect(
          page.locator(".account-card").filter({ hasText: name }),
        ).toBeVisible();
        await noOverflow();
        return page.evaluate(
          (name) =>
            JSON.parse(
              localStorage.getItem("arcwise-preview-v1")!,
            ).accounts.find((a: { name: string }) => a.name === name).id,
          name,
        ) as Promise<string>;
      }
      async function operation(
        id: string,
        type: string,
        fields: Record<string, string>,
      ) {
        await page.goto("/operations/new?account=" + id);
        await page
          .getByLabel("Тип операции", { exact: true })
          .selectOption(type);
        for (const [label, value] of Object.entries(fields))
          await page.getByLabel(label, { exact: true }).fill(value);
        await page
          .getByLabel("Заметка", { exact: true })
          .fill("Проверка мультиактивного учёта");
        await page
          .getByLabel("Настроение", { exact: true })
          .selectOption("по плану");
        await page
          .getByRole("button", { name: "Сохранить операцию", exact: true })
          .click();
        await expect(
          page.getByRole("heading", { name: "Журнал операций", exact: true }),
        ).toBeVisible();
        await noOverflow();
      }
      const currency = await create("currency", "Долларовый счёт"),
        metal = await create("metal", "Золотой счёт"),
        smart = await create("smart", "ЦФА в Т-Инвестициях"),
        pds = await create("pds", "Договор ПДС");
      await operation(currency, "DEPOSIT", {
        "Количество, USD": "100.12345678",
      });
      await operation(metal, "BUY", {
        "Количество, г": "1.23456789",
        "Фактическая цена, ₽ за грамм": "8000",
      });
      await operation(pds, "DEPOSIT", { "Сумма, ₽": "36000" });
      await operation(pds, "COFINANCING", { "Сумма, ₽": "12000" });
      await operation(pds, "INVESTMENT_RESULT", {
        "Фактический инвестиционный результат, ₽": "-100",
      });
      await page.goto("/portfolio?account=" + smart);
      await page.getByRole("button", { name: "Добавить выпуск ЦФА" }).click();
      let dialog = page.getByRole("dialog");
      await dialog.getByLabel("Название выпуска").fill("Тестовый выпуск ЦФА");
      await dialog
        .getByLabel("Эмитент", { exact: true })
        .fill("Тестовый эмитент");
      await dialog
        .getByRole("button", { name: "Сохранить выпуск", exact: true })
        .click();
      await expect(dialog).toHaveCount(0);
      await operation(smart, "DEPOSIT", { "Сумма, ₽": "5000" });
      await operation(smart, "BUY", {
        "Количество, ед. ЦФА": "2.5",
        "Фактическая цена, ₽ за ед. ЦФА": "1000",
      });
      await page.goto("/portfolio?account=" + smart);
      await expect(
        page.getByText("Общая оценка неполная:", { exact: false }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Оценка и реквизиты", exact: true })
        .click();
      dialog = page.getByRole("dialog");
      await dialog.getByLabel("Оценка за единицу, ₽").fill("1100");
      await dialog
        .getByLabel("Источник оценки")
        .fill("Учебная выписка платформы");
      await dialog
        .getByRole("button", { name: "Сохранить выпуск", exact: true })
        .click();
      await expect(dialog).toHaveCount(0);
      await expect(
        page.getByText("Общая оценка неполная:", { exact: false }),
      ).toHaveCount(0);
      await page.reload();
      await expect(
        page.locator("tbody").filter({ hasText: "Тестовый выпуск ЦФА" }),
      ).toContainText("2,5");
      await noOverflow();
      await page.goto("/operations?account=" + currency);
      await page.locator(".operation-info").first().click();
      await page
        .getByLabel("Количество, USD", { exact: true })
        .fill("101.12345678");
      await page
        .getByRole("button", { name: "Сохранить операцию", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "Журнал операций", exact: true }),
      ).toBeVisible();
      await page.goto("/portfolio");
      await expect(
        page.getByRole("heading", { name: "Валюта, металлы, ЦФА и ПДС" }),
      ).toBeVisible();
      await expect(
        page.getByText("Инвестиционный результат", { exact: true }),
      ).toBeVisible();
      await noOverflow();
      await page.screenshot({
        path: `output/multi-asset/${theme}/${viewport.width}/portfolio.png`,
        fullPage: true,
      });
      await page.goto("/accounts");
      await noOverflow();
      await page.screenshot({
        path: `output/multi-asset/${theme}/${viewport.width}/accounts.png`,
        fullPage: true,
      });
      await page.goto("/operations/new?account=" + metal);
      await page
        .getByLabel("Тип операции", { exact: true })
        .selectOption("SELL");
      await page.getByLabel("Количество, г", { exact: true }).fill("2");
      await page
        .getByLabel("Фактическая цена, ₽ за грамм", { exact: true })
        .fill("9000");
      await expect(
        page.getByRole("button", { name: "Сохранить операцию", exact: true }),
      ).toBeDisabled();
      await expect(
        page.getByText("Недостаточно единиц актива", { exact: false }),
      ).toBeVisible();
      await noOverflow();
      await page.screenshot({
        path: `output/multi-asset/${theme}/${viewport.width}/operation.png`,
        fullPage: true,
      });
      await page.goto("/goals");
      await noOverflow();
      await page.screenshot({
        path: `output/multi-asset/${theme}/${viewport.width}/goals.png`,
        fullPage: true,
      });
      expect(errors).toEqual([]);
    });
  }
