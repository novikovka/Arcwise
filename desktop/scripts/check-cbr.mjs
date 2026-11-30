// Read-only check of the real CBR endpoints with the production parser.
import { fetchReferenceQuotes } from "../src/lib/reference-quotes.ts";
const result = await fetchReferenceQuotes(
  ["USD", "JPY", "CNY"],
  ["XAU", "XAG", "XPT", "XPD"],
);
console.log(
  JSON.stringify(
    { source: "CBR", quotes: result.quotes, errors: result.errors },
    null,
    2,
  ),
);
if (result.errors.length || result.quotes.length !== 7) process.exitCode = 1;
