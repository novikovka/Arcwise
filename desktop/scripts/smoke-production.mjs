import { spawn } from "node:child_process";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "preview",
    "--host",
    "127.0.0.1",
    "--port",
    "4173",
    "--strictPort",
  ],
  { windowsHide: true, stdio: "pipe" },
);
let browser;
try {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch("http://127.0.0.1:4173/");
      if (r.ok) break;
    } catch {
      /* Wait for the local preview process. */
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || "chrome",
    headless: true,
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:4173/portfolio");
  await page.getByRole("heading", { name: "Вход в аккаунт" }).waitFor();
  await page
    .getByRole("button", { name: "Открыть локальный просмотр" })
    .click();
  await page.getByRole("heading", { name: "Обзор портфеля" }).waitFor();
  assert.match(
    await page.locator(".kpis .stat").first().innerText(),
    /609\s?742/,
  );
  await page.goto("http://127.0.0.1:4173/portfolio");
  await page.reload();
  await page.getByRole("heading", { name: "Портфель", exact: true }).waitFor();
  assert.equal(await page.locator("tbody tr").count(), 8);
  await page.getByRole("button", { name: "Тёмная", exact: true }).click();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  assert.deepEqual(errors, []);
  console.log(
    "PASS: production dist — вход, локальный просмотр, 8 позиций, прямой /portfolio, reload и тёмная тема без ошибок JavaScript.",
  );
} finally {
  await browser?.close();
  server.kill();
}
