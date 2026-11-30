import {
  admin,
  authenticate,
  handle,
  HttpError,
  json,
  readBody,
} from "../_shared/http.ts";
import {
  normalizeQuote,
  rows,
  type IssResponse,
} from "../../../src/lib/moex.ts";
import type { Instrument, Quote } from "../../../src/types.ts";
async function iss(path: string) {
  const response = await fetch("https://iss.moex.com/iss/" + path, {
    signal: AbortSignal.timeout(12000),
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new HttpError(502, `MOEX ответил ${response.status}`);
  return (await response.json()) as IssResponse;
}
async function resolve(instrument: Instrument): Promise<Instrument> {
  const payload = await iss(
    `securities/${encodeURIComponent(instrument.secid)}.json?iss.meta=off`,
  );
  const board = rows(payload.boards)
    .filter((b) => Number(b.is_traded) === 1 && b.engine === "stock")
    .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
    .find((b) => ["shares", "bonds"].includes(String(b.market)));
  return board
    ? {
        ...instrument,
        board: String(board.boardid),
        market: String(board.market),
        engine: "stock",
      }
    : instrument;
}
Deno.serve((req) =>
  handle(req, async (headers) => {
    const { db } = await authenticate(req);
    const body = await readBody(req);
    if (
      !Array.isArray(body.secids) ||
      body.secids.length < 1 ||
      body.secids.length > 30 ||
      !body.secids.every(
        (s) => typeof s === "string" && /^[A-Z0-9]{1,20}$/.test(s),
      )
    )
      throw new HttpError(400, "Передайте от 1 до 30 разрешённых secids");
    const secids = [...new Set(body.secids as string[])];
    if (
      body.history !== undefined &&
      (typeof body.history !== "string" || !secids.includes(body.history))
    )
      throw new HttpError(400, "История только для запрошенной бумаги");
    const { data: instruments, error } = await db
      .from("instruments")
      .select("*")
      .in("secid", secids);
    if (error) throw error;
    if (instruments?.length !== secids.length)
      throw new HttpError(400, "Бумаги нет в разрешённом справочнике");
    const server = admin();
    const { data: cached, error: cacheError } = await db
      .from("market_cache")
      .select("*")
      .in("secid", secids);
    if (cacheError) throw cacheError;
    const errors: string[] = [];
    const quotes = await Promise.all(
      (instruments as Instrument[]).map(async (instrument) => {
        const cache = cached?.find((c) => c.secid === instrument.secid);
        const old = cache?.quote as Quote | undefined;
        if (old && Date.now() - Date.parse(cache!.fetched_at) < 60000)
          return {
            ...old,
            stale:
              old.stale ||
              !old.quoteTime ||
              Date.now() - Date.parse(old.quoteTime) > 20 * 60000,
          };
        try {
          const resolved = await resolve(instrument);
          const route = `engines/stock/markets/${resolved.market}/boards/${resolved.board}/securities/${encodeURIComponent(resolved.secid)}.json?iss.meta=off`;
          const payload = await iss(route);
          const quote = normalizeQuote(resolved, payload);
          if (quote.priceRub === null) {
            errors.push(`${instrument.secid}: нет котировки`);
            return old ? { ...old, stale: true } : quote;
          }
          const saved = await server.from("market_cache").upsert({
            secid: instrument.secid,
            quote,
            fetched_at: quote.fetchedAt,
          });
          if (saved.error) throw saved.error;
          return quote;
        } catch {
          errors.push(`${instrument.secid}: источник MOEX недоступен`);
          return old
            ? { ...old, stale: true }
            : ({
                secid: instrument.secid,
                priceRub: null,
                rawPrice: null,
                priceKind: instrument.price_kind,
                quoteTime: null,
                fetchedAt: new Date().toISOString(),
                source: "MOEX",
                stale: true,
                priceStatus: "unavailable",
              } as Quote);
        }
      }),
    );
    let candles: { time: string; close: number }[] = [];
    if (body.history) {
      try {
        const inst = await resolve(
          (instruments as Instrument[]).find((i) => i.secid === body.history)!,
        );
        const till = new Date().toISOString().slice(0, 10);
        const from = new Date(Date.now() - 183 * 86400000)
          .toISOString()
          .slice(0, 10);
        const route = `engines/stock/markets/${inst.market}/boards/${inst.board}/securities/${encodeURIComponent(inst.secid)}/candles.json?iss.meta=off&from=${from}&till=${till}&interval=24`;
        for (let start = 0; start < 300; start += 100) {
          const payload = await iss(route + "&start=" + start);
          const chunk = rows(payload.candles);
          candles.push(
            ...chunk.flatMap((r) =>
              r.close == null || !Number.isFinite(Number(r.close))
                ? []
                : [
                    {
                      time: String(r.begin),
                      close:
                        inst.price_kind === "percent"
                          ? (Number(r.close) * Number(inst.face_value)) / 100
                          : Number(r.close),
                    },
                  ],
            ),
          );
          if (chunk.length < 100) break;
        }
      } catch {
        errors.push("История MOEX недоступна");
      }
    }
    return json({ quotes, candles, errors }, 200, headers);
  }),
);
