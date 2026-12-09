import { test, expect } from "@playwright/test";
const disclaimer =
  "AI-ассистент использует искусственный интеллект и может ошибаться. Его ответы не являются индивидуальной инвестиционной рекомендацией.";
for (const theme of ["light", "dark"])
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
  ]) {
    test(`${theme} ${viewport.width} — девять исправлений, цели и профиль`, async ({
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
      const path = `output/fixes/${theme}/${viewport.width}`;
      const screenshot = async (name: string) => {
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
        ).toBe(true);
        await page.screenshot({ path: `${path}/${name}.png`, fullPage: true });
      };
      await page.goto("/overview");
      await expect(
        page.locator(".kpis .stat .muted").allTextContents(),
      ).resolves.toEqual([
        "Стоимость портфеля",
        "Доходность за всё время",
        "Изменение за день",
        "Свободные деньги",
      ]);
      await expect(page.locator(".kpis .stat").nth(1)).toContainText(/9\s?742/);
      await expect(page.locator(".kpis .stat").nth(2)).toContainText("—");
      await screenshot("overview");
      const plot = page.locator(".overview-chart .recharts-area-curve");
      await expect(plot).toBeVisible();
      expect((await plot.boundingBox())!.height).toBeGreaterThan(30);
      expect(
        (await page.locator(".overview-chart .value-chart").boundingBox())!
          .height,
      ).toBeGreaterThan(140);
      const structure = await page.locator(".overview-structure").boundingBox();
      const attention = await page.locator(".attention").boundingBox();
      expect(attention!.width).toBeCloseTo(structure!.width, 0);
      expect(attention!.y - structure!.y - structure!.height).toBeCloseTo(
        14,
        0,
      );
      await page.setViewportSize({
        ...viewport,
        height: viewport.height + 250,
      });
      expect(
        Math.abs(
          (await page.locator(".overview-structure").boundingBox())!.height -
            structure!.height,
        ),
      ).toBeLessThan(2);
      await page.setViewportSize(viewport);
      await page.goto("/accounts");
      const total = await page
        .locator(".account-header-actions .align-right")
        .boundingBox();
      const addAccount = await page
        .getByRole("button", { name: "Добавить счёт", exact: true })
        .boundingBox();
      expect(addAccount!.x - total!.x - total!.width).toBeGreaterThanOrEqual(
        23,
      );
      const widths: number[] = [];
      for (const count of [0, 1, 2, 4, 7]) {
        await page.evaluate((count) => {
          const d = JSON.parse(localStorage.getItem("arcwise-preview-v1")!);
          const template = d.accounts[0] ?? {
            id: "size-base",
            user_id: "preview",
            account_type: "broker",
            name: "Счёт",
            broker_label: "Банк",
            cover_id: "teal-blue",
            is_demo: false,
            created_at: new Date().toISOString(),
          };
          d.accounts = Array.from({ length: count }, (_, i) => ({
            ...template,
            id: "size-" + i,
            name:
              i === 0
                ? "Очень длинное название счёта для проверки переноса и сохранения доступных действий"
                : "Счёт " + i,
          }));
          d.operations = [];
          d.asset_operations = [];
          d.private_assets = [];
          d.diary_entries = [];
          localStorage.setItem("arcwise-preview-v1", JSON.stringify(d));
        }, count);
        await page.reload();
        await expect(page.locator(".account-card")).toHaveCount(count);
        if (count)
          widths.push(
            (await page.locator(".account-card").first().boundingBox())!.width,
          );
        await screenshot("accounts-" + count);
      }
      expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1);
      for (const cover of await page
        .locator(".account-card .account-cover")
        .all()) {
        const box = (await cover.boundingBox())!,
          value = (await cover.locator(":scope > strong").boundingBox())!;
        expect(value.y + value.height).toBeLessThanOrEqual(box.y + box.height);
      }
      await expect(page.locator(".new-account")).toHaveCount(0);
      await page
        .getByRole("button", { name: "Добавить счёт", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page
        .getByRole("dialog")
        .getByLabel("Название", { exact: true })
        .fill("Отменённый счёт");
      await page
        .getByRole("dialog")
        .getByRole("radio", { name: "Фиолетовая", exact: true })
        .check();
      await screenshot("new-account-dialog");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page.locator(".account-card")).toHaveCount(7);
      await page
        .getByRole("button", { name: "Добавить счёт", exact: true })
        .click();
      await expect(
        page.getByRole("dialog").getByLabel("Название", { exact: true }),
      ).toHaveValue("");
      await page
        .getByRole("button", { name: "Закрыть окно", exact: true })
        .click();
      await page.goto("/operations");
      const caption = await page.locator(".flow-caption").boundingBox(),
        chart = await page.locator(".flow-chart").boundingBox();
      expect(caption!.y).toBeGreaterThanOrEqual(chart!.y + chart!.height);
      await screenshot("operations");
      await page.goto("/assistant");
      await expect(page.locator(".assistant-disclaimer")).toHaveText(
        disclaimer,
      );
      expect(
        await page
          .locator(".assistant-disclaimer")
          .evaluate((el) => parseFloat(getComputedStyle(el).fontSize)),
      ).toBeGreaterThanOrEqual(12);
      await expect(
        page.getByRole("textbox", { name: "Сообщение ассистенту" }),
      ).toBeInViewport();
      await screenshot("assistant");
      await page.goto("/settings");
      const group = page.getByRole("group", { name: "Классы активов в целях" });
      await expect(group.getByRole("checkbox")).toHaveCount(8);
      await group.getByRole("checkbox", { name: /Деньги/ }).click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Отмена", exact: true })
        .click();
      await expect(
        group.getByRole("checkbox", { name: /Деньги/ }),
      ).toBeChecked();
      await group.getByRole("checkbox", { name: /Деньги/ }).click();
      await page
        .getByRole("button", { name: "Обнулить в черновике и настроить цели" })
        .click();
      await expect(page.locator(".goal-draft-notice")).toBeVisible();
      await page
        .getByRole("button", { name: "Отменить изменения", exact: true })
        .click();
      await page.goto("/settings");
      await expect(
        group.getByRole("checkbox", { name: /Деньги/ }),
      ).toBeChecked();
      for (const label of ["Валюта", "Металлы", "ПДС", "ЦФА"])
        await group
          .getByRole("checkbox", { name: label, exact: true })
          .uncheck();
      await page.goto("/goals");
      await expect(page.locator(".target-row")).toHaveCount(4);
      await expect(page.locator(".slider-field")).toHaveCount(4);
      await screenshot("goals-four");
      await page.goto("/settings");
      await group.getByRole("checkbox", { name: /Деньги/ }).click();
      await page
        .getByRole("button", { name: "Обнулить в черновике и настроить цели" })
        .click();
      await expect(page.locator(".slider-field")).toHaveCount(3);
      await expect(
        page.getByRole("button", { name: "Сохранить цели", exact: true }),
      ).toBeDisabled();
      await page
        .locator(".slider-field")
        .filter({ hasText: "Облигации" })
        .getByRole("slider")
        .fill("65");
      await page
        .getByRole("button", { name: "Сохранить цели", exact: true })
        .click();
      await expect(page.locator(".goal-draft-notice")).toHaveCount(0);
      await page.reload();
      await expect(page.locator(".slider-field")).toHaveCount(3);
      await screenshot("goals-three");
      // Existing hidden assets stay in the total denominator and produce an explicit warning.
      await page.evaluate(() => {
        const d = JSON.parse(localStorage.getItem("arcwise-preview-v1")!);
        const now = new Date().toISOString();
        d.operations = [
          {
            id: "cash",
            client_request_id: "cash",
            user_id: "preview",
            account_id: d.accounts[0].id,
            type: "DEPOSIT",
            secid: null,
            occurred_at: now,
            created_at: now,
            quantity: null,
            price_rub: null,
            amount_rub: "200",
            fee_rub: "0",
            note: "",
          },
        ];
        d.operations.push({
          ...d.operations[0],
          id: "buy-stock",
          client_request_id: "buy-stock",
          type: "BUY",
          secid: "SBER",
          quantity: 1,
          price_rub: "100",
          amount_rub: null,
          created_at: new Date(Date.now() + 1).toISOString(),
        });
        localStorage.setItem("arcwise-preview-v1", JSON.stringify(d));
      });
      await page.reload();
      await expect(
        page.getByText(
          "В портфеле есть активы вне выбранной целевой структуры.",
          { exact: false },
        ),
      ).toBeVisible();
      await expect(page.locator(".target-row")).toHaveCount(3);
      await expect(
        page.locator(".target-row").filter({ hasText: "Деньги" }),
      ).toHaveCount(0);
      await expect(
        page.locator(".target-row").filter({ hasText: "Валюта" }),
      ).toHaveCount(0);
      await expect(
        page.locator(".target-row").filter({ hasText: "Акции" }),
      ).toContainText("74,1");
      await page.goto("/settings");
      for (const label of ["Валюта", "Металлы", "ПДС", "ЦФА"])
        await group.getByRole("checkbox", { name: label, exact: true }).check();
      await group.getByRole("checkbox", { name: /Деньги/ }).check();
      await page.reload();
      await expect(group.getByRole("checkbox", { checked: true })).toHaveCount(
        8,
      );
      await screenshot("settings");
      await page.evaluate(() => {
        const d = JSON.parse(localStorage.getItem("arcwise-preview-v1")!);
        d.targets = {
          bonds: 100,
          stocks: 0,
          funds: 0,
          cash: 0,
          currency: 0,
          metals: 0,
          pds: 0,
          dfa: 0,
        };
        localStorage.setItem("arcwise-preview-v1", JSON.stringify(d));
      });
      await page.reload();
      for (const label of [
        "Акции",
        "Фонды",
        "Деньги · RUB",
        "Валюта",
        "Металлы",
        "ПДС",
        "ЦФА",
      ])
        await group
          .getByRole("checkbox", { name: label, exact: true })
          .uncheck();
      await group
        .getByRole("checkbox", { name: "Облигации", exact: true })
        .click();
      await expect(page.getByRole("alert")).toContainText(
        "Оставьте хотя бы один",
      );
      await expect(
        group.getByRole("checkbox", { name: "Облигации", exact: true }),
      ).toBeChecked();
      for (const label of [
        "Акции",
        "Фонды",
        "Деньги · RUB",
        "Валюта",
        "Металлы",
        "ПДС",
        "ЦФА",
      ])
        await group.getByRole("checkbox", { name: label, exact: true }).check();
      await page.goto("/profile");
      await expect(page.locator(".profile-editor")).toHaveCount(0);
      await expect(page.locator(".profile-values")).toContainText(
        "Деморежим — аккаунт не создан",
      );
      await page.getByRole("button", { name: "Изменить", exact: true }).click();
      await page
        .getByLabel("Имя и фамилия", { exact: true })
        .fill("Отменённое имя");
      await page.getByRole("button", { name: "Отмена", exact: true }).click();
      await expect(page.locator(".profile-values")).not.toContainText(
        "Отменённое имя",
      );
      await page.getByRole("button", { name: "Изменить", exact: true }).click();
      await page.getByLabel("Имя и фамилия", { exact: true }).fill("   ");
      await page
        .getByRole("button", { name: "Сохранить изменения", exact: true })
        .click();
      await expect(page.getByRole("alert")).toContainText("Укажите имя");
      await page
        .getByLabel("Имя и фамилия", { exact: true })
        .fill("Не должно сохраниться");
      await page.evaluate(() => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (key === "arcwise-preview-v1")
            throw new DOMException("storage blocked", "QuotaExceededError");
          return original.call(this, key, value);
        };
      });
      await page
        .getByRole("button", { name: "Сохранить изменения", exact: true })
        .click();
      await expect(page.getByRole("alert")).toContainText(
        "Не удалось сохранить изменения в браузере",
      );
      await page.reload();
      await expect(page.locator(".profile-values")).not.toContainText(
        "Не должно сохраниться",
      );
      await page.getByRole("button", { name: "Изменить", exact: true }).click();
      await page
        .getByLabel("Имя и фамилия", { exact: true })
        .fill("Сохранённое Имя");
      await page.getByLabel("Никнейм", { exact: true }).fill("saved_name");
      await page
        .getByRole("button", { name: "Сохранить изменения", exact: true })
        .click();
      await page.reload();
      await expect(page.locator(".profile-editor")).toHaveCount(0);
      await expect(page.locator(".profile-values")).toContainText(
        "Сохранённое Имя",
      );
      await expect(
        page.getByRole("heading", { name: "Подписка", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "Сеанс", exact: true }),
      ).toBeVisible();
      await screenshot("profile");
      await page.goto("/risk-profile");
      const needle = page.locator(".risk-needle");
      const before = await needle.evaluate(
        (el) => getComputedStyle(el).transform,
      );
      await page
        .locator(".risk-questions>.card")
        .first()
        .getByRole("button")
        .first()
        .click();
      await page.waitForTimeout(100);
      const middle = await needle.evaluate(
        (el) => getComputedStyle(el).transform,
      );
      await page.waitForTimeout(550);
      const after = await needle.evaluate(
        (el) => getComputedStyle(el).transform,
      );
      expect(middle).not.toBe(before);
      expect(middle).not.toBe(after);
      await page
        .locator(".risk-questions>.card")
        .first()
        .getByRole("button")
        .last()
        .click();
      await page.waitForTimeout(75);
      await page
        .locator(".risk-questions>.card")
        .first()
        .getByRole("button")
        .first()
        .click();
      await page.waitForTimeout(600);
      expect(
        await needle.evaluate((el) => getComputedStyle(el).transform),
      ).toBe(after);
      await page.emulateMedia({ reducedMotion: "reduce" });
      expect(
        await needle.evaluate((el) => getComputedStyle(el).transitionDuration),
      ).toBe("0s");
      await screenshot("risk");
      await page.goto("/notifications");
      await page.evaluate(() => {
        const d = JSON.parse(localStorage.getItem("arcwise-preview-v1")!);
        d.notifications = Array.from({ length: 3 }, (_, i) => ({
          id: "notice" + i,
          user_id: "preview",
          kind: "Длинное уведомление " + i,
          subject_key: "notice" + i,
          body: "Длинное описание события. ".repeat(30),
          route: "/goals",
          read_at: null,
          created_at: new Date().toISOString(),
        }));
        localStorage.setItem("arcwise-preview-v1", JSON.stringify(d));
      });
      await page.reload();
      const feed = await page.locator(".notifications-feed").boundingBox(),
        container = await page.locator(".app-container").boundingBox();
      expect(feed!.width).toBeGreaterThan(container!.width - 70);
      await screenshot("notifications");
      await page
        .getByRole("button", { name: "Настройки уведомлений", exact: true })
        .click();
      await expect(page.getByRole("dialog")).toBeVisible();
      expect(errors).toEqual([]);
    });
  }
