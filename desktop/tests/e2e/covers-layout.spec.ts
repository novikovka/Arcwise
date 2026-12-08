import { test, expect } from "@playwright/test";
const viewports = [
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];
for (const theme of ["light", "dark"])
  for (const viewport of viewports) {
    test(`${theme} ${viewport.width} — обложки, предпросмотр, сохранение и прокрутка`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.addInitScript((theme) => {
        sessionStorage.setItem("arcwise-preview", "true");
        localStorage.setItem("arcwise-theme", theme);
      }, theme);
      await page.goto("/accounts");
      const seed = page.locator(".account-card").first();
      await expect(seed.locator(".account-cover")).toHaveAttribute(
        "data-cover-id",
        "teal-blue",
      );
      await page
        .getByRole("button", { name: "Добавить счёт", exact: true })
        .click();
      const form = page.locator(".new-account");
      await form
        .getByLabel("Название", { exact: true })
        .fill("Счёт с личной обложкой");
      await form
        .getByLabel("Брокер / банк / НПФ", { exact: true })
        .fill("Мой брокер");
      const variants = [
        ["teal-blue", "Бирюзово-синяя"],
        ["violet", "Фиолетовая"],
        ["sky", "Сине-голубая"],
        ["emerald", "Изумрудная"],
        ["graphite", "Графитовая"],
        ["rose", "Розово-лиловая"],
      ];
      for (const [id, label] of variants) {
        await form.getByRole("radio", { name: label, exact: true }).check();
        await expect(
          form.getByRole("radio", { name: label, exact: true }),
        ).toBeChecked();
        await expect(
          form.getByLabel("Предварительный вид счёта"),
        ).toHaveAttribute("data-cover-id", id);
      }
      await form
        .getByRole("button", { name: "Создать счёт", exact: true })
        .scrollIntoViewIfNeeded();
      await expect(
        form.getByRole("button", { name: "Создать счёт", exact: true }),
      ).toBeInViewport();
      await form
        .getByRole("button", { name: "Создать счёт", exact: true })
        .click();
      const saved = page
        .locator(".account-card")
        .filter({ hasText: "Счёт с личной обложкой" });
      await expect(saved.locator(".account-cover")).toHaveAttribute(
        "data-cover-id",
        "rose",
      );
      await page.reload();
      await expect(saved.locator(".account-cover")).toHaveAttribute(
        "data-cover-id",
        "rose",
      );
      await saved
        .getByRole("button", { name: "Изменить", exact: true })
        .click();
      const editor = page.getByRole("dialog");
      await editor
        .getByRole("radio", { name: "Изумрудная", exact: true })
        .check();
      await expect(
        editor.getByLabel("Предварительный вид счёта"),
      ).toHaveAttribute("data-cover-id", "emerald");
      await editor
        .getByRole("button", { name: "Сохранить", exact: true })
        .scrollIntoViewIfNeeded();
      await expect(
        editor.getByRole("button", { name: "Сохранить", exact: true }),
      ).toBeInViewport();
      await editor
        .getByRole("button", { name: "Сохранить", exact: true })
        .click();
      await page.reload();
      await expect(saved.locator(".account-cover")).toHaveAttribute(
        "data-cover-id",
        "emerald",
      );
      // Delete a different account: the remaining card changes list position, never its cover.
      await page
        .locator(".account-card")
        .filter({ hasText: "Тестовый счёт" })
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
      await expect(page.locator(".account-card")).toHaveCount(1);
      await expect(saved.locator(".account-cover")).toHaveAttribute(
        "data-cover-id",
        "emerald",
      );
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        )
        .toBe(true);
      await page.screenshot({
        path: `output/revision/${theme}/${viewport.width}x${viewport.height}/accounts.png`,
        fullPage: true,
      });
    });
    test(`${theme} ${viewport.width} — таблица, длинная форма и независимая прокрутка чата`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.addInitScript((theme) => {
        sessionStorage.setItem("arcwise-preview", "true");
        localStorage.setItem("arcwise-theme", theme);
      }, theme);
      await page.goto("/portfolio");
      await expect(page.locator("tbody tr")).toHaveCount(8);
      expect(
        await page
          .locator(".table-scroll")
          .evaluate((el) => getComputedStyle(el).overflowX),
      ).toBe("auto");
      await page.locator(".table-scroll").evaluate((el) => {
        const table = el.querySelector("table")!;
        table.style.minWidth = "1800px";
        el.scrollLeft = 300;
      });
      expect(
        await page.locator(".table-scroll").evaluate((el) => el.scrollLeft),
      ).toBeGreaterThan(0);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.goto("/operations/new");
      await page
        .getByLabel("Заметка — попадёт в дневник")
        .fill("Длинная заметка\n".repeat(80));
      await page.getByLabel("Заметка — попадёт в дневник").evaluate((el) => {
        (el as HTMLTextAreaElement).style.height = "900px";
      });
      await page
        .getByRole("button", { name: "Сохранить операцию", exact: true })
        .scrollIntoViewIfNeeded();
      await expect(
        page.getByRole("button", { name: "Сохранить операцию", exact: true }),
      ).toBeInViewport();
      // Browser fixture messages test layout only; they are explicitly local demo responses.
      await page.evaluate(() => {
        const data = JSON.parse(localStorage.getItem("arcwise-preview-v1")!);
        const id = crypto.randomUUID();
        data.conversations = [
          {
            id,
            user_id: "preview",
            title: "Проверка прокрутки",
            created_at: new Date().toISOString(),
          },
        ];
        data.messages = Array.from({ length: 40 }, (_, i) => ({
          id: crypto.randomUUID(),
          user_id: "preview",
          conversation_id: id,
          role: i % 2 ? "assistant" : "user",
          content: "Сообщение для проверки прокрутки. ".repeat(15),
          status: "local_demo",
          client_request_id: crypto.randomUUID(),
          created_at: new Date(Date.now() + i).toISOString(),
        }));
        localStorage.setItem("arcwise-preview-v1", JSON.stringify(data));
      });
      const id = await page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("arcwise-preview-v1")!)
            .conversations[0].id,
      );
      await page.goto("/assistant/" + id);
      await expect(page.locator(".chat-message")).toHaveCount(40);
      const input = page.getByRole("textbox", { name: "Сообщение ассистенту" });
      await expect(input).toBeInViewport();
      const before = await input.boundingBox();
      const scroll = await page.locator(".chat-messages").evaluate((el) => {
        el.scrollTop = 0;
        return { scrollHeight: el.scrollHeight, clientHeight: el.clientHeight };
      });
      expect(scroll.scrollHeight).toBeGreaterThan(scroll.clientHeight);
      const after = await input.boundingBox();
      expect(Math.abs(before!.y - after!.y)).toBeLessThan(1);
      expect(await page.evaluate(() => scrollY)).toBe(0);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: `output/revision/${theme}/${viewport.width}x${viewport.height}/chat.png`,
        fullPage: true,
      });
    });
  }
test("счёт из старого локального хранилища получает default без восстановления удалённых счетов", async ({
  page,
}) => {
  await page.addInitScript(() =>
    sessionStorage.setItem("arcwise-preview", "true"),
  );
  await page.goto("/accounts");
  await page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem("arcwise-preview-v1")!);
    delete data.accounts[0].cover_id;
    localStorage.setItem("arcwise-preview-v1", JSON.stringify(data));
  });
  await page.reload();
  await expect(page.locator(".account-card .account-cover")).toHaveAttribute(
    "data-cover-id",
    "teal-blue",
  );
  await page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem("arcwise-preview-v1")!);
    data.accounts = [];
    data.operations = [];
    data.diary_entries = [];
    localStorage.setItem("arcwise-preview-v1", JSON.stringify(data));
  });
  await page.reload();
  await expect(page.locator(".account-card")).toHaveCount(0);
});
