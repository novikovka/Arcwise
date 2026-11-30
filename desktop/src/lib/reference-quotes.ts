import { Decimal } from "decimal.js";
import type { ReferenceQuote } from "../types.ts";
const isoDate = (date: string) => {
  const match = /^(\d{2})[./](\d{2})[./](\d{4})$/.exec(date);
  if (!match) throw new Error("Некорректная дата ЦБ");
  return `${match[3]}-${match[2]}-${match[1]}`;
};
const value = (s: string) =>
  new Decimal(s.replace(/\s/g, "").replace(",", "."));
const tag = (xml: string, name: string) =>
  new RegExp(`<${name}[^>]*>([^<]*)</${name}>`, "i").exec(xml)?.[1] ?? "";
export function parseCurrencies(
  xml: string,
  fetchedAt = new Date().toISOString(),
): ReferenceQuote[] {
  const date = /\bDate=["']([^"']+)["']/i.exec(xml)?.[1];
  if (!date) throw new Error("ЦБ не вернул дату курсов");
  const asOf = isoDate(date);
  const output: ReferenceQuote[] = [];
  for (const match of xml.matchAll(/<Valute\b[^>]*>([\s\S]*?)<\/Valute>/gi)) {
    const code = tag(match[1], "CharCode").trim(),
      nominal = value(tag(match[1], "Nominal")),
      price = value(tag(match[1], "Value"));
    if (
      !/^[A-Z]{3}$/.test(code) ||
      !price.isFinite() ||
      !nominal.isFinite() ||
      !price.gt(0) ||
      !nominal.gt(0)
    )
      throw new Error("Некорректный курс ЦБ");
    output.push({
      code,
      priceRub: price.div(nominal).toString(),
      asOf,
      fetchedAt,
      source: "CBR",
      unit: "currency",
      stale: Date.parse(fetchedAt) - Date.parse(asOf) > 7 * 86400000,
    });
  }
  if (!output.length) throw new Error("ЦБ не вернул курсы валют");
  return output;
}
export function parseMetals(
  xml: string,
  fetchedAt = new Date().toISOString(),
): ReferenceQuote[] {
  const codes: Record<string, string> = {
      "1": "XAU",
      "2": "XAG",
      "3": "XPT",
      "4": "XPD",
    },
    latest = new Map<string, ReferenceQuote>();
  for (const match of xml.matchAll(/<Record\b([^>]*)>([\s\S]*?)<\/Record>/gi)) {
    const code = codes[/\bCode=["']([^"']+)["']/i.exec(match[1])?.[1] ?? ""],
      date = /\bDate=["']([^"']+)["']/i.exec(match[1])?.[1];
    if (!code || !date) continue;
    const asOf = isoDate(date),
      price = value(tag(match[2], "Buy"));
    if (!price.isFinite() || !price.gt(0))
      throw new Error("Некорректная цена металла ЦБ");
    if (!latest.has(code) || latest.get(code)!.asOf < asOf)
      latest.set(code, {
        code,
        priceRub: price.toString(),
        asOf,
        fetchedAt,
        source: "CBR",
        unit: "gram",
        stale: Date.parse(fetchedAt) - Date.parse(asOf) > 7 * 86400000,
      });
  }
  if (!latest.size) throw new Error("ЦБ не вернул цены металлов");
  return [...latest.values()];
}
export async function fetchReferenceQuotes(
  currencies: string[],
  metals: string[],
): Promise<{ quotes: ReferenceQuote[]; errors: string[] }> {
  const quotes: ReferenceQuote[] = [],
    errors: string[] = [];
  const moscowDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const end = new Date(moscowDate + "T12:00:00Z"),
    start = new Date(end.getTime() - 31 * 86400000);
  const date = (d: Date) =>
    `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
  async function xml(path: string) {
    const r = await fetch("https://www.cbr.ru/scripts/" + path, {
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) throw new Error(`ЦБ ответил ${r.status}`);
    return new TextDecoder("windows-1251").decode(await r.arrayBuffer());
  }
  const tasks = await Promise.allSettled([
    currencies.some((c) => c !== "RUB")
      ? xml(`XML_daily.asp?date_req=${date(end)}`).then(parseCurrencies)
      : Promise.resolve([] as ReferenceQuote[]),
    metals.length
      ? xml(
          `xml_metall.asp?date_req1=${date(start)}&date_req2=${date(end)}`,
        ).then(parseMetals)
      : Promise.resolve([] as ReferenceQuote[]),
  ]);
  tasks.forEach((result, index) => {
    if (result.status === "fulfilled")
      quotes.push(
        ...result.value.filter((q) =>
          (index === 0 ? currencies : metals).includes(q.code),
        ),
      );
    else
      errors.push(
        index === 0
          ? "Источник курсов валют ЦБ недоступен"
          : "Источник цен металлов ЦБ недоступен",
      );
  });
  for (const code of [...currencies.filter((c) => c !== "RUB"), ...metals])
    if (!quotes.some((q) => q.code === code))
      errors.push(`${code}: нет справочной цены ЦБ`);
  return { quotes, errors };
}
export function demoReferenceQuotes(): Record<string, ReferenceQuote> {
  const values: Record<string, string> = {
    USD: "90",
    EUR: "100",
    CNY: "12.5",
    GBP: "115",
    CHF: "105",
    JPY: "0.6",
    XAU: "8000",
    XAG: "100",
    XPT: "3000",
    XPD: "2800",
  };
  return Object.fromEntries(
    Object.entries(values).map(([code, priceRub]) => [
      code,
      {
        code,
        priceRub,
        asOf: new Date().toISOString().slice(0, 10),
        fetchedAt: new Date().toISOString(),
        source: "synthetic_demo",
        unit: code.startsWith("X") ? "gram" : "currency",
        stale: false,
      },
    ]),
  );
}
