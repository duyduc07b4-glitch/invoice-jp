import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, invoiceFromCsv } from '../src/csv.js';
import { buildInvoice } from '../src/invoice.js';

const HEADER =
  'seller_name,seller_registration_number,seller_address,seller_tel,buyer_name,date,number,withholding_tax,description,quantity,unit_price,tax_rate';

test('CSV with quoted commas parses correctly', () => {
  const rows = parseCsv('a,b\n"x, y","he said ""hi"""\n');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].a, 'x, y');
  assert.equal(rows[0].b, 'he said "hi"');
});

test('CSV input builds the same invoice as JSON', () => {
  const csv = [
    HEADER,
    '株式会社サンプル,T1234567890123,,,田中商店,2026-11-28,INV-1,,コンサルティング料,1,100000,10',
    ',,,,,,,,食品詰め合わせ,2,5000,8',
  ].join('\n');
  const inv = buildInvoice(invoiceFromCsv(csv));
  assert.equal(inv.seller.registrationNumber, 'T1234567890123');
  assert.equal(inv.groups.find((g) => g.taxRate === 10).tax, 10000);
  assert.equal(inv.groups.find((g) => g.taxRate === 8).tax, 800);
  assert.equal(inv.total, 120800);
});

test('CSV missing a required column is rejected', () => {
  const csv = 'seller_name,buyer_name\nX,Y\n';
  assert.throws(() => invoiceFromCsv(csv), /missing required column/);
});

test('CSV non-numeric amount is rejected with the row number', () => {
  const csv = [HEADER, 'S,T1234567890123,,,B,2026-11-28,,,item,abc,100,10'].join('\n');
  assert.throws(() => invoiceFromCsv(csv), /row 2.*quantity/);
});

test('CSV withholding flag is honored', () => {
  const csv = [HEADER, 'S,T1234567890123,,,B,2026-11-28,,true,報酬,1,100000,10'].join('\n');
  const inv = buildInvoice(invoiceFromCsv(csv));
  assert.equal(inv.withholding, 10210);
  assert.equal(inv.amountDue, 99790);
});
