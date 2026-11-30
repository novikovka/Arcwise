const cases = [
  ["SBER", "shares", "TQBR"],
  ["LQDT", "shares", "TQTF"],
  ["SU26238RMFS4", "bonds", "TQOB"],
];
for (const [secid, market, board] of cases) {
  try {
    const r = await fetch(
      `https://iss.moex.com/iss/engines/stock/markets/${market}/boards/${board}/securities/${secid}.json?iss.meta=off`,
      { signal: AbortSignal.timeout(15000) },
    );
    if (!r.ok) throw new Error("HTTP " + r.status);
    const json = await r.json();
    const blocks = Object.fromEntries(
      ["marketdata", "securities"].map((key) => {
        const block = json[key];
        const row = block?.data?.find(
          (row) => row[block.columns.indexOf("SECID")] === secid,
        );
        return [
          key,
          row
            ? Object.fromEntries(
                block.columns
                  .map((c, i) => [c, row[i]])
                  .filter(([c]) =>
                    [
                      "SECID",
                      "LAST",
                      "MARKETPRICE",
                      "PREVPRICE",
                      "FACEVALUE",
                      "ACCRUEDINT",
                      "SYSTIME",
                      "UPDATETIME",
                    ].includes(c),
                  ),
              )
            : null,
        ];
      }),
    );
    console.log(JSON.stringify({ secid, status: r.status, ...blocks }));
  } catch (e) {
    console.log(JSON.stringify({ secid, error: e.message }));
    process.exitCode = 1;
  }
}
