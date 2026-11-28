// Minimal CSV support for invoice-jp (zero dependencies).
//
// Layout: one header row, then one row per invoice line item. Invoice-level
// fields (seller, buyer, date, number) are read from the first data row;
// later rows only need the item columns filled in.
//
// Columns (header names, exact):
//   seller_name, seller_registration_number, seller_address, seller_tel,
//   buyer_name, date, number, withholding_tax,
//   description, quantity, unit_price, tax_rate
//
// Standard CSV quoting is supported ("..." fields, "" escapes, CRLF).

/** Parse CSV text into an array of row objects keyed by header name. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const src = String(text).replace(/^\uFEFF/, ''); // strip BOM

  const endField = () => {
    row.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  while (i < src.length) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += c;
      i += 1;
      continue;
    }
    if (c === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (c === ',') {
      endField();
      i += 1;
      continue;
    }
    if (c === '\n') {
      endRow();
      i += 1;
      continue;
    }
    if (c === '\r') {
      i += 1;
      continue;
    }
    field += c;
    i += 1;
  }
  if (inQuotes) throw new Error('CSV parse error: unterminated quoted field');
  if (field.length > 0 || row.length > 0) endRow();

  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ''));
  if (nonEmpty.length === 0) throw new Error('CSV is empty');

  const header = nonEmpty[0].map((h) => h.trim());
  return nonEmpty.slice(1).map((cells) => {
    const obj = {};
    header.forEach((h, idx) => {
      obj[h] = (cells[idx] ?? '').trim();
    });
    return obj;
  });
}

const REQUIRED_COLUMNS = [
  'seller_name',
  'seller_registration_number',
  'buyer_name',
  'date',
  'description',
  'quantity',
  'unit_price',
  'tax_rate',
];

function parseNumber(raw, label, rowNo) {
  if (raw === '' || raw === undefined) throw new Error(`CSV row ${rowNo}: ${label} is empty`);
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new Error(`CSV row ${rowNo}: ${label} "${raw}" is not a number`);
  return n;
}

/** Convert parsed CSV rows into the invoice data object used by invoice.js. */
export function invoiceFromCsvRows(rows) {
  if (rows.length === 0) throw new Error('CSV has a header but no data rows');
  const first = rows[0];
  for (const col of REQUIRED_COLUMNS) {
    if (!(col in first)) throw new Error(`CSV is missing required column "${col}"`);
  }

  const data = {
    seller: {
      name: first.seller_name,
      registrationNumber: first.seller_registration_number,
      address: first.seller_address || undefined,
      tel: first.seller_tel || undefined,
    },
    buyer: { name: first.buyer_name },
    date: first.date,
    number: first.number || undefined,
    withholdingTax:
      first.withholding_tax === undefined || first.withholding_tax === ''
        ? undefined
        : /^(true|1|yes)$/i.test(first.withholding_tax),
    items: rows.map((r, idx) => ({
      description: r.description,
      quantity: parseNumber(r.quantity, 'quantity', idx + 2),
      unitPrice: parseNumber(r.unit_price, 'unit_price', idx + 2),
      taxRate: parseNumber(r.tax_rate, 'tax_rate', idx + 2),
    })),
  };
  return data;
}

/** Convenience: CSV text -> invoice data object. */
export function invoiceFromCsv(text) {
  return invoiceFromCsvRows(parseCsv(text));
}
