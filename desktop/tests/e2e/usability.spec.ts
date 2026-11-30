import { test, expect } from "@playwright/test";
for (const theme of ["light", "dark"])
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
  ]) {
    test(`${theme} ${viewport.width} — модели, счета, настроение, риск и настройки уведомлений`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.addInitScript((theme) => {
        sessionStorage.setItem("arcwise-preview", "true");
        localStorage.setItem("arcwise-theme", theme);
      }, theme);
      await page.goto("/assistant");
      const models = page.getByRole("group", {
        name: "Выбор модели ассистента",
      });
      await expect(
        models.getByRole("radio", { name: /DeepSeek Flash/ }),
      ).toBeChecked();
      const modelBox = await page.locator(".model-picker-card").boundingBox(),
        chatBox = await page.locator(".chat").boundingBox();
      expect(modelBox!.x).toBeGreaterThan(chatBox!.x + chatBox!.width);
      await page
        .getByRole("textbox", { name: "Сообщение ассистенту" })
        .fill("Как оценить риск?");
      await page
        .getByRole("button", { name: "Локальный демоответ", exact: true })
        .click();
      await expect(page.locator(".chat-message")).toHaveCount(2);
      await models.getByRole("radio", { name: /DeepSeek V4 Pro/ }).check();
      await expect(
        models.getByRole("radio", { name: /DeepSeek V4 Pro/ }),
      ).toBeChecked();
      await expect(page.locator(".selected-model-caption")).toContainText(
        "DeepSeek V4 Pro",
      );
      await expect(page.locator(".chat-message")).toHaveCount(2);
      await page.reload();
      await expect(
        models.getByRole("radio", { name: /DeepSeek V4 Pro/ }),
      ).toBeChecked();
      await expect(page.locator(".chat-message")).toHaveCount(2);
      expect(
        await page.evaluate(() =>
          JSON.parse(
            localStorage.getItem("arcwise-preview-v1")!,
          ).messages.every((m: { model_id: unknown }) => m.model_id === null),
        ),
      ).toBe(true);
      await page.screenshot({
        path: `output/usability/${theme}/${viewport.width}x${viewport.height}/assistant.png`,
        fullPage: true,
      });
      await page.goto("/settings");
      await expect(
        page.getByText("DeepSeek · серверная настройка"),
      ).toHaveCount(0);
      await page.goto("/accounts");
      const form = page.locator(".new-account");
      await expect(form.getByRole("radio")).toHaveCount(9);
      const first = await page.locator(".account-card").first().boundingBox();
      const editor = await form.boundingBox();
      expect(editor!.x).toBeGreaterThan(first!.x + first!.width);
      await form
        .getByLabel("Название", { exact: true })
        .fill("Новый счёт с длинным названием для проверки высоты карточки");
      await form
        .getByLabel("Брокер / банк / НПФ", { exact: true })
        .fill("Ручной учёт");
      await form.getByRole("radio", { name: "Солнечная", exact: true }).check();
      await expect(
        form.getByLabel("Предварительный вид счёта"),
      ).toHaveAttribute("data-cover-id", "sunshine");
      await form
        .getByRole("button", { name: "Добавить счёт", exact: true })
        .click();
      const yellow = page
        .locator(".account-card")
        .filter({ hasText: "Новый счёт с длинным названием" });
      await expect(yellow.locator(".account-cover")).toHaveAttribute(
        "data-cover-id",
        "sunshine",
      );
      const boxes = await page
        .locator(".account-card")
        .evaluateAll((els) =>
          els.map((el) => el.getBoundingClientRect().height),
        );
      expect(Math.max(...boxes) - Math.min(...boxes)).toBeLessThan(1);
      const right = await form.boundingBox();
      expect(Math.abs(right!.x - editor!.x)).toBeLessThan(1);
      await page.screenshot({
        path: `output/usability/${theme}/${viewport.width}x${viewport.height}/accounts.png`,
        fullPage: true,
      });
      await page.goto("/operations/new?type=BUY&secid=SU26238RMFS4");
      await page
        .getByLabel("Настроение при решении")
        .selectOption("сомневаюсь");
      const risk = page.getByLabel("Влияние операции на риск-профиль");
      await expect(risk).toContainText("Кредитный риск");
      await expect(risk).toContainText("не подтверждено");
      await expect(risk).toContainText("демонстрационным ценам", {
        ignoreCase: true,
      });
      await page.screenshot({
        path: `output/usability/${theme}/${viewport.width}x${viewport.height}/operation-risk.png`,
        fullPage: true,
      });
      await page
        .getByRole("button", { name: "Сохранить операцию", exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: "Журнал операций", exact: true }),
      ).toBeVisible();
      const saved = await page.evaluate(() => {
        const data = JSON.parse(localStorage.getItem("arcwise-preview-v1")!);
        return data.operations.find(
          (o: { mood: string }) => o.mood === "сомневаюсь",
        ).id;
      });
      await page.goto("/operations/" + saved + "/edit");
      await expect(page.getByLabel("Настроение при решении")).toHaveValue(
        "сомневаюсь",
      );
      await page.getByLabel("Настроение при решении").selectOption("по плану");
      await page
        .getByRole("button", { name: "Сохранить операцию", exact: true })
        .click();
      await page.goto("/diary");
      const note = page.locator(".diary-entry").filter({ hasText: "по плану" });
      await expect(note).toHaveCount(1);
      await page.reload();
      await expect(note).toHaveCount(1);
      await page.goto("/notifications");
      await expect(
        page.getByRole("heading", { name: "Когда уведомлять" }),
      ).toHaveCount(0);
      await page
        .getByRole("button", { name: "Настройки уведомлений", exact: true })
        .click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toContainText("Telegram-бот");
      await expect(dialog).toContainText("Не подключён");
      const toggle = dialog.getByRole("switch", { name: "Отклонение от цели" });
      const old = await toggle.getAttribute("aria-checked");
      await toggle.click();
      await expect(toggle).toHaveAttribute(
        "aria-checked",
        old === "true" ? "false" : "true",
      );
      await dialog.getByRole("button", { name: "Готово" }).click();
      await page.reload();
      await page
        .getByRole("button", { name: "Настройки уведомлений", exact: true })
        .click();
      await expect(
        page.getByRole("switch", { name: "Отклонение от цели" }),
      ).toHaveAttribute("aria-checked", old === "true" ? "false" : "true");
      await page.screenshot({
        path: `output/usability/${theme}/${viewport.width}x${viewport.height}/notifications-settings.png`,
        fullPage: true,
      });
      await page.keyboard.press("Escape");
      await page.goto("/overview");
      await expect(
        page.getByRole("button", { name: "Обновить котировки", exact: true }),
      ).toBeVisible();
      await expect(page.locator(".quote-refresh")).toContainText(
        "Демокотировки",
      );
      await page
        .getByRole("button", { name: "Обновить котировки", exact: true })
        .click();
      await expect(page.getByRole("alert")).toContainText(
        "MOEX и ЦБ РФ не подключены в локальном просмотре. Показаны демонстрационные цены.",
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    });
  }
