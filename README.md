# invoice-jp

Generate a Japanese **qualified invoice (適格請求書)** — the format required by
Japan's invoice system (インボイス制度, in force since October 2023) — from
plain JSON or CSV data. **Fully offline, zero dependencies**: your sales data
never leaves your machine, unlike web invoice tools and SaaS billing apps.

## Why

Every freelancer and small business in Japan must issue invoices that carry
six statutory elements and compute consumption tax the legally prescribed
way: amounts grouped **by tax rate** (10% standard / 8% reduced), with the
tax computed **once per rate group per invoice** and rounded down — not per
line. Getting that rounding wrong by a few yen makes the buyer's input tax
credit （仕入税額控除） non-compliant. `invoice-jp` implements the rules
exactly and validates the data before rendering, so a malformed registration
number or a missing field fails loudly instead of producing a bad invoice.

## Install

```sh
npm install -g invoice-jp   # or run directly: node src/cli.js ...
```

Requires Node.js ≥ 18. No dependencies.

## Usage

```sh
invoice-jp examples/sample.json                    # plain-text invoice
invoice-jp examples/sample.json --format html      # printable HTML (A4)
invoice-jp examples/sample.csv                     # same invoice from CSV
invoice-jp examples/sample.json --out invoice.html --format html
cat invoice.json | invoice-jp -                    # JSON from stdin
```

Exit code is `0` on success, `1` on data/parse errors (all problems are
listed), `2` on usage errors.

## Input format

### JSON

```json
{
  "seller": {
    "name": "株式会社サンプル製作所",
    "registrationNumber": "T1234567890123",
    "address": "東京都千代田区千代田1-1-1",
    "tel": "03-0000-0000"
  },
  "buyer": { "name": "田中商店" },
  "date": "2026-11-28",
  "number": "INV-2026-001",
  "withholdingTax": false,
  "items": [
    { "description": "コンサルティング料", "quantity": 1, "unitPrice": 100000, "taxRate": 10 },
    { "description": "食品詰め合わせ", "quantity": 2, "unitPrice": 5000, "taxRate": 8 }
  ]
}
```

Rules:

- `seller.registrationNumber` — the invoice-system registration number,
  `T` followed by exactly 13 digits. Anything else is rejected.
- `unitPrice` is **tax-exclusive** （税抜）, in whole yen. `quantity` may be
  fractional (e.g. `0.5` hours).
- `taxRate` is `10` (standard) or `8` (reduced rate, 軽減税率）.
- `withholdingTax: true` deducts withholding income tax （源泉徴収） of
  10.21% of the tax-exclusive total, rounded down — for freelancer fees
  （報酬・料金）.

### CSV

One header row, then one row per line item. Invoice-level fields
(seller, buyer, date, number, withholding flag) are read from the first
data row; later rows only need the item columns.

```csv
seller_name,seller_registration_number,seller_address,seller_tel,buyer_name,date,number,withholding_tax,description,quantity,unit_price,tax_rate
株式会社サンプル製作所,T1234567890123,,,,田中商店,2026-11-28,INV-2026-001,,コンサルティング料,1,100000,10
,,,,,,,,食品詰め合わせ,2,5000,8
```

Standard CSV quoting (`"..."`, `""` escapes) is supported.

## Tax calculation (statutory method)

For each tax-rate group on the invoice:

```
group tax = floor(group tax-exclusive subtotal × rate / 100)
```

Tax is computed **once per group per invoice** and rounded **down**
（切り捨て） — the method the invoice system prescribes. Reduced-rate (8%)
items are marked with ※ in the item list, as required.

The rendered invoice contains all six mandatory elements of a qualified
invoice: (1) seller name + registration number, (2) transaction date,
(3) item descriptions with reduced-rate marks, (4) per-rate subtotals and
applicable rates, (5) per-rate consumption tax amounts, (6) buyer name.

## Library use

```js
import { buildInvoice, renderText, renderHtml } from 'invoice-jp';
import { invoiceFromCsv } from 'invoice-jp/csv';

const inv = buildInvoice(data);       // validates + computes totals
process.stdout.write(renderText(inv)); // or renderHtml(inv)
```

`buildInvoice` throws an `Error` whose message lists **every** validation
problem found (the error also carries a `validationErrors` array).

## Not yet included

- Tax-inclusive （税込） unit-price input mode
- Rounding-mode selection （四捨五入 / 切り上げ） — currently always
  切り捨て， the most common statutory default
- PDF output (print the HTML to PDF from any browser)
- 電子帳簿保存法 / e-invoice (Peppol) export

## License

MIT © 2026 Nguyen Duy Duc
