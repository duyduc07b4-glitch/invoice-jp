---
name: invoice-jp
description: Generate a Japanese qualified invoice (適格請求書) for Japan's invoice system (インボイス制度) from JSON or CSV data, with consumption tax computed the statutory way — amounts grouped by tax rate (10% standard / 8% reduced), tax calculated once per rate group per invoice and rounded down. Use when issuing or checking invoices for Japanese clients, especially freelancer and small-business billing that must carry the six statutory elements so the buyer can claim input tax credit. Never use it for tax-inclusive unit prices or non-Japanese invoices.
---

# invoice-jp

`invoice-jp` renders a Japanese **qualified invoice (適格請求書)** — the
format required by Japan's invoice system (インボイス制度, in force since
October 2023) — from plain JSON or CSV data. It validates the data
first, so a malformed registration number or a missing field fails
loudly instead of producing a non-compliant invoice, and it computes
consumption tax exactly the way the system prescribes:

```
group tax = floor(group tax-exclusive subtotal × rate / 100)
```

Tax is computed **once per rate group per invoice** and rounded
**down** （切り捨て) — never per line. Getting this wrong by a few yen
makes the buyer's input tax credit （仕入税額控除） non-compliant.

Requires Node.js ≥ 18. Zero dependencies, fully offline — sales data
never leaves the machine. Not on npm; run it in place from a clone of
the repository.

## When to use

- Issuing an invoice to a Japanese client that must qualify under the
  invoice system (all six statutory elements present).
- Freelancer billing in Japan, including the withholding-tax option
  （源泉徴収, 10.21% of the tax-exclusive total, rounded down) for
  報酬・料金 fees.
- Checking that an invoice's per-rate tax amounts were computed with
  the statutory rounding, not per-line rounding.

## When NOT to use

- Unit prices are tax-inclusive （税込）: input is tax-exclusive （税抜）
  only; a tax-inclusive mode is not implemented.
- A rounding mode other than 切り捨て is required: 四捨五入 / 切り上げ
  selection is not implemented.
- PDF output is needed directly: render the HTML format and print it
  to PDF from a browser.
- Peppol / e-invoice export or 電子帳簿保存法 workflows: not supported.

## Commands

Run from the repository clone:

```bash
node src/cli.js examples/sample.json                    # plain-text invoice
node src/cli.js examples/sample.json --format html      # printable HTML (A4)
node src/cli.js examples/sample.csv                     # same invoice from CSV
node src/cli.js invoice.json --out invoice.html --format html
cat invoice.json | node src/cli.js -                    # JSON from stdin
```

Exit codes: `0` success · `1` data/parse errors (every problem is
listed) · `2` usage errors.

## Input

JSON: a `seller` (with `registrationNumber` — `T` followed by exactly
13 digits; anything else is rejected), a `buyer`, `date`, `number`,
optional `withholdingTax`, and `items` with `description`, `quantity`
(may be fractional), tax-exclusive `unitPrice` in whole yen, and
`taxRate` `10` or `8`. Reduced-rate (8%) items are marked with ※ in
the item list, as required.

CSV: one header row, then one row per line item; invoice-level fields
are read from the first data row, later rows only need the item
columns. Standard CSV quoting is supported. See `examples/sample.json`
and `examples/sample.csv` in the repository.

## Verified behavior (smoke-tested 30/11/2026, fictional data)

- A fictional invoice (seller 株式会社サンプル工房, registration
  T9876543210987) with one ¥50,000 item at 10% and three ¥1,000 items
  at 8% rendered with per-rate tax of ¥5,000 and ¥240, subtotal
  ¥53,000, total tax ¥5,240, total ¥58,240 — matching a hand
  computation of the statutory formula. The 8% item carried the ※
  reduced-rate mark.
- The same invoice supplied as CSV produced identical totals;
  `--format html --out` wrote a complete printable A4 HTML page;
  JSON piped on stdin worked the same way.
- A registration number of `T123` was rejected with exit 1 and the
  message that it must be "T" followed by exactly 13 digits; running
  with no input exited 2.

## Guarantees (enforced by tests)

1. Tax is grouped by rate and rounded down once per group per
   invoice — the statutory method, not per-line rounding.
2. Validation reports **every** problem at once (the thrown error
   also carries a `validationErrors` array in library use); nothing
   is rendered from invalid data.
3. The rendered invoice contains all six mandatory elements of a
   qualified invoice: seller name + registration number, transaction
   date, item descriptions with reduced-rate marks, per-rate
   subtotals and rates, per-rate tax amounts, buyer name.

## Library use

```js
import { buildInvoice, renderText, renderHtml } from './src/invoice.js';
import { invoiceFromCsv } from './src/csv.js';

const inv = buildInvoice(data);       // validates + computes totals
process.stdout.write(renderText(inv)); // or renderHtml(inv)
```

## Limitations

Honest list:

- Tax-exclusive unit prices only; always 切り捨て rounding.
- No direct PDF output (print the HTML), no Peppol/e-invoice export.
