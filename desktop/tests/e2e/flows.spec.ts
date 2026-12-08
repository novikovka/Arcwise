import { test, expect, type Page } from "@playwright/test";
async function preview(page: Page, theme: string) {
  await page.goto("/login");
  await page.evaluate(
    (theme) => localStorage.setItem("arcwise-theme", theme),
    theme,
  );
  await page.reload();
  await page
    .getByRole("button", { name: "Открыть локальный просмотр" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Обзор портфеля" }),
  ).toBeVisible();
  await expect(page.locator(".kpis .stat").first()).toContainText(/609\s?742/);
}
for (const theme of ["light", "dark"]) {
  test(`${theme} — счета, операции, пересчёт, удаление и отсутствие повторного seed`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await preview(page, theme);
    await page.getByRole("link", { name: "Счета", exact: true }).click();
    await page
      .getByRole("button", { name: "Добавить счёт", exact: true })
      .click();
    await page.getByLabel("Название", { exact: true }).fill("Отдельный счёт");
    await page
      .getByLabel("Брокер / банк / НПФ", { exact: true })
      .fill("Ручной учёт");
    await page
      .getByRole("button", { name: "Создать счёт", exact: true })
      .click();
    const second = page
      .locator(".account-card")
      .filter({ hasText: "Отдельный счёт" });
    await expect(second).toContainText("0 ₽");
    await second.getByRole("button", { name: "Изменить", exact: true }).click();
    await page
      .getByRole("dialog")
      .getByLabel("Название", { exact: true })
      .fill("Переименованный");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Сохранить", exact: true })
      .click();
    await expect(
      page.locator(".account-card").filter({ hasText: "Переименованный" }),
    ).toBeVisible();
    const account = await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("arcwise-preview-v1")!).accounts.find(
          (a: { name: string }) => a.name === "Переименованный",
        ).id as string,
    );
    await page.goto("/operations/new?type=DEPOSIT&account=" + account);
    await page.getByLabel("Сумма, ₽", { exact: true }).fill("1000");
    await page
      .getByLabel("Заметка — попадёт в дневник")
      .fill("Тестовое пополнение");
    await page
      .getByRole("button", { name: "Сохранить операцию", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Журнал операций" }),
    ).toBeVisible();
    await page.goto("/operations/new?type=BUY&account=" + account);
    await page.getByLabel("Количество, шт.").fill("2");
    await page.getByLabel("Цена за 1 шт., ₽").fill("100,00");
    await page.getByLabel("Комиссия, ₽").fill("10");
    await page
      .getByLabel("Заметка — попадёт в дневник")
      .fill("Моя учебная покупка");
    await expect(page.locator(".operation-total")).toContainText("210");
    await page
      .getByRole("button", { name: "Сохранить операцию", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Журнал операций" }),
    ).toBeVisible();
    await page.goto("/portfolio?account=" + account);
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await expect(page.locator("tbody tr")).toContainText("105");
    await expect(page.locator("tfoot")).toContainText("790");
    await page.goto("/operations?account=" + account);
    await page.getByRole("button", { name: /Пополнение/ }).click();
    await page.getByLabel("Сумма, ₽", { exact: true }).fill("100");
    await expect(
      page.getByRole("button", { name: "Сохранить операцию", exact: true }),
    ).toBeDisabled();
    await expect(page.getByText(/Недостаточно денег на счёте/)).toBeVisible();
    await page.goto("/operations?account=" + account);
    const deposit = page
      .locator(".operation-row")
      .filter({ hasText: "Тестовое пополнение" });
    await deposit.getByRole("button", { name: "Действия с операцией" }).click();
    await page.getByRole("button", { name: "Удалить", exact: true }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Подтвердить" })
      .click();
    await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
      "Недостаточно денег",
    );
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Отмена" })
      .click();
    await page.goto("/accounts");
    await page
      .locator(".account-card")
      .filter({ hasText: "Переименованный" })
      .getByRole("button", { name: "Изменить", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Удалить счёт" })
      .click();
    await expect(page.getByRole("dialog")).toContainText("2 операций");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Подтвердить" })
      .click();
    await expect(page.locator(".account-card")).toHaveCount(1);
    await page
      .locator(".account-card")
      .getByRole("button", { name: "Изменить", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Удалить счёт" })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Подтвердить" })
      .click();
    await expect(page.locator(".account-card")).toHaveCount(0);
    await page.reload();
    await expect(page.locator(".account-card")).toHaveCount(0);
    await page.goto("/profile");
    await page.getByRole("button", { name: "Выйти из аккаунта" }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Подтвердить" })
      .click();
    await page.goto("/portfolio");
    await expect(
      page.getByRole("heading", { name: "Вход в аккаунт" }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Открыть локальный просмотр" })
      .click();
    await expect(page.locator(".kpis .stat").first()).toContainText("0 ₽");
  });
  test(`${theme} — дневник, чат, цели, настройки, тариф и модальные окна`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await preview(page, theme);
    await page.goto("/diary");
    await page
      .getByRole("button", { name: "Новая запись", exact: true })
      .click();
    await page
      .getByLabel("Запись", { exact: true })
      .fill("Мой план: долгий горизонт и облигации");
    await page.getByLabel("Теги через запятую").fill("стратегия, проверка");
    await page.getByLabel("Настроение при решении").selectOption("сомневаюсь");
    await page.getByRole("button", { name: "Сохранить запись" }).click();
    await page
      .getByRole("textbox", { name: "Поиск дневника" })
      .fill("Мой план");
    await expect(page.locator(".diary-entry")).toHaveCount(1);
    await page
      .getByRole("textbox", { name: "Вопрос по дневнику" })
      .fill("Какой у меня план?");
    await page.getByRole("button", { name: "Спросить", exact: true }).click();
    await expect(page.getByRole("dialog")).toContainText("до 6");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.goto("/assistant");
    await page
      .getByRole("textbox", { name: "Сообщение ассистенту" })
      .fill("Где главный риск?");
    await page.getByRole("button", { name: "Отправить сообщение" }).click();
    await expect(page.getByRole("alert")).toContainText("AI ещё не подключён");
    await page
      .getByRole("button", { name: "Локальный демоответ", exact: true })
      .click();
    await expect(page.locator(".chat-message.user")).toHaveCount(1);
    await expect(page.locator(".chat-message.assistant")).toHaveCount(1);
    await expect(page.locator(".chat-message.assistant")).toContainText(
      "DeepSeek не вызывался",
    );
    await page.getByRole("button", { name: "Записать в дневник" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Запись сохранена" }),
    ).toContainText("Запись сохранена");
    await page.reload();
    await expect(page.locator(".chat-message.assistant")).toHaveCount(1);
    await page.goto("/goals");
    const ranges = page.getByRole("slider");
    await ranges.nth(0).focus();
    await page.keyboard.press("ArrowLeft");
    await expect(
      page.getByRole("button", { name: "Сохранить цели" }),
    ).toBeDisabled();
    await ranges.nth(1).focus();
    await page.keyboard.press("ArrowRight");
    await page.getByRole("button", { name: "Сохранить цели" }).click();
    await expect(page.getByRole("status")).toContainText(
      "Классы и цели сохранены",
    );
    await page.getByRole("button", { name: "Сразу к цели" }).click();
    await expect(
      page.getByText("Сократить стоимость класса").first(),
    ).toBeVisible();
    await page.goto("/risk-profile");
    await page.getByRole("button", { name: /1–3 года/ }).click();
    await page.getByRole("button", { name: "Сохранить ответы" }).click();
    await page.reload();
    await expect(
      page.getByRole("button", { name: /1–3 года/ }),
    ).toHaveAttribute("aria-pressed", "true");
    await page.goto("/settings");
    const target = theme === "light" ? "Тёмная" : "Светлая";
    await page
      .getByRole("button", { name: target, exact: true })
      .last()
      .click();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute(
      "data-theme",
      theme === "light" ? "dark" : "light",
    );
    await page
      .getByRole("switch", {
        name: "Записи дневника — в модель только по запросу",
      })
      .click();
    await page.goto("/diary");
    await page
      .getByRole("textbox", { name: "Вопрос по дневнику" })
      .fill("Мой план");
    await expect(
      page.getByRole("button", { name: "Спросить", exact: true }),
    ).toBeDisabled();
    // A legacy profile without a nickname must still be able to change its demo plan.
    await page.evaluate(() => {
      const d = JSON.parse(localStorage.getItem("arcwise-preview-v1")!);
      d.profile.nickname = "";
      localStorage.setItem("arcwise-preview-v1", JSON.stringify(d));
    });
    await page.goto("/plans");
    await page.getByRole("button", { name: "Выбрать «Плюс»" }).click();
    await expect(page.getByRole("dialog")).toContainText(
      "деньги не списываются",
    );
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Подтвердить" })
      .click();
    await page.goto("/profile");
    await expect(page.getByText("Текущий тариф: Плюс")).toBeVisible();
    await page.getByRole("button", { name: "Изменить", exact: true }).click();
    await page.getByLabel("Имя и фамилия").fill("Тестовый Инвестор");
    await page.getByLabel("Никнейм", { exact: true }).fill("test_investor");
    await page.getByRole("button", { name: "Сохранить изменения" }).click();
    await page.reload();
    await expect(page.locator(".profile-values")).toContainText(
      "Тестовый Инвестор",
    );
    await page.goto("/notifications");
    await page
      .getByRole("button", { name: "Отметить всё прочитанным" })
      .click();
    await expect(page.locator(".page-header")).toContainText("0 новых");
    await page
      .getByRole("button", { name: "Настройки уведомлений", exact: true })
      .click();
    await page.getByRole("button", { name: "О подключении" }).click();
    await expect(page.getByRole("dialog")).toContainText("не входят");
    await page.getByRole("button", { name: "Понятно" }).click();
  });
}
test("вход, регистрация, 404 и восстановление не создают фиктивную сессию", async ({
  page,
}) => {
  await page.goto("/portfolio");
  await expect(page).toHaveURL(/\/login/);
  await page.getByRole("button", { name: "Забыли пароль?" }).click();
  await expect(page.getByRole("dialog")).toContainText("Письмо не отправлено");
  await page.getByRole("button", { name: "Понятно" }).click();
  await page.getByRole("link", { name: "Создать аккаунт" }).click();
  await expect(
    page.getByRole("heading", { name: "Создать аккаунт" }),
  ).toBeVisible();
  await page.goto("/нет-такой-страницы");
  await expect(
    page.getByRole("heading", { name: "404 · Страница не найдена" }),
  ).toBeVisible();
});
