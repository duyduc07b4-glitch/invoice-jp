import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildInvoice, validateInvoice, renderText, renderHtml } from '../src/invoice.js';

const base = () => ({
  seller: { name: '株式会社サンプル', registrationNumber: 'T1234567890123' },
  buyer: { name: '田中商店' },
  date: '2026-11-28',
  items: [{ description: 'コンサルティング料', quantity: 1, unitPrice: 100000, taxRate: 10 }],
});

test('single-rate invoice (10% only): subtotal, tax, total', () => {
  const inv = buildInvoice(base());
  assert.equal(inv.groups.length, 1);
  assert.equal(inv.groups[0].taxRate, 10);
  assert.equal(inv.groups[0].subtotal, 100000);
  assert.equal(inv.groups[0].tax, 10000);
  assert.equal(inv.subtotal, 100000);
  assert.equal(inv.taxTotal, 10000);
  assert.equal(inv.total, 110000);
  assert.equal(inv.amountDue, 110000);
});

test('mixed 8% + 10% invoice: per-rate groups computed separately', () => {
  const data = base();
  data.items = [
    { description: 'コンサルティング料', quantity: 1, unitPrice: 100000, taxRate: 10 },
    { description: '事務用品', quantity: 3, unitPrice: 980, taxRate: 10 },
    { description: '食品詰め合わせ', quantity: 2, unitPrice: 5000, taxRate: 8 },
  ];
  const inv = buildInvoice(data);
  assert.equal(inv.groups.length, 2);
  const g10 = inv.groups.find((g) => g.taxRate === 10);
  const g8 = inv.groups.find((g) => g.taxRate === 8);
  assert.equal(g10.subtotal, 102940);
  assert.equal(g10.tax, 10294);
  assert.equal(g8.subtotal, 10000);
  assert.equal(g8.tax, 800);
  assert.equal(inv.subtotal, 112940);
  assert.equal(inv.taxTotal, 11094);
  assert.equal(inv.total, 124034);
  // reduced-rate line is flagged for the ※ mark
  assert.equal(inv.lines.find((l) => l.taxRate === 8).reduced, true);
  assert.equal(inv.lines.find((l) => l.taxRate === 10).reduced, false);
});

test('tax is rounded DOWN once per rate group, not per line', () => {
  const data = base();
  // 3 lines of 99 yen at 10%: per-line rounding would give 9*3 = 27;
  // the statutory method: floor(297 * 10%) = floor(29.7) = 29.
  data.items = [
    { description: 'a', quantity: 1, unitPrice: 99, taxRate: 10 },
    { description: 'b', quantity: 1, unitPrice: 99, taxRate: 10 },
    { description: 'c', quantity: 1, unitPrice: 99, taxRate: 10 },
  ];
  const inv = buildInvoice(data);
  assert.equal(inv.groups[0].subtotal, 297);
  assert.equal(inv.groups[0].tax, 29);
});

test('tax rounding down: fractional yen is truncated (98 yen at 10% -> 9)', () => {
  const data = base();
  data.items = [{ description: 'x', quantity: 1, unitPrice: 98, taxRate: 10 }];
  const inv = buildInvoice(data);
  assert.equal(inv.groups[0].tax, 9);
  assert.equal(inv.total, 107);
});

test('tax rounding down at 8%: 999 yen -> 79 yen tax', () => {
  const data = base();
  data.items = [{ description: '食品', quantity: 1, unitPrice: 999, taxRate: 8 }];
  const inv = buildInvoice(data);
  assert.equal(inv.groups[0].tax, 79); // floor(79.92)
});

test('invalid registration numbers are rejected', () => {
  const bad = [
    '1234567890123', // missing T
    'T123456789012', // 12 digits
    'T12345678901234', // 14 digits
    'T12345678901A3', // letter inside
    't1234567890123', // lowercase t
  ];
  for (const rn of bad) {
    const data = base();
    data.seller.registrationNumber = rn;
    const errors = validateInvoice(data);
    assert.ok(
      errors.some((e) => e.includes('registrationNumber')),
      `expected rejection for ${rn}, got: ${errors.join('; ')}`,
    );
    assert.throws(() => buildInvoice(data), /registrationNumber/);
  }
});

test('valid registration number T + 13 digits is accepted', () => {
  const data = base();
  data.seller.registrationNumber = 'T9876543210987';
  assert.deepEqual(validateInvoice(data), []);
});

test('missing required fields are all reported at once', () => {
  const errors = validateInvoice({});
  assert.ok(errors.some((e) => e.includes('seller')));
  assert.ok(errors.some((e) => e.includes('buyer')));
  assert.ok(errors.some((e) => e.includes('date')));
  assert.ok(errors.some((e) => e.includes('items')));
});

test('missing seller name / buyer name / item fields are rejected', () => {
  const d1 = base();
  delete d1.seller.name;
  assert.ok(validateInvoice(d1).some((e) => e.includes('seller.name')));

  const d2 = base();
  d2.buyer = {};
  assert.ok(validateInvoice(d2).some((e) => e.includes('buyer.name')));

  const d3 = base();
  d3.items = [{ quantity: 1, unitPrice: 100, taxRate: 10 }];
  assert.ok(validateInvoice(d3).some((e) => e.includes('description')));

  const d4 = base();
  d4.items = [];
  assert.ok(validateInvoice(d4).some((e) => e.includes('items')));
});

test('unsupported tax rate and bad numbers are rejected', () => {
  const d1 = base();
  d1.items[0].taxRate = 5;
  assert.ok(validateInvoice(d1).some((e) => e.includes('taxRate')));

  const d2 = base();
  d2.items[0].quantity = 0;
  assert.ok(validateInvoice(d2).some((e) => e.includes('quantity')));

  const d3 = base();
  d3.items[0].unitPrice = -100;
  assert.ok(validateInvoice(d3).some((e) => e.includes('unitPrice')));

  const d4 = base();
  d4.items[0].unitPrice = 100.5;
  assert.ok(validateInvoice(d4).some((e) => e.includes('unitPrice')));
});

test('invalid dates are rejected', () => {
  const d1 = base();
  d1.date = '2026/11/28';
  assert.ok(validateInvoice(d1).some((e) => e.includes('date')));

  const d2 = base();
  d2.date = '2026-02-30';
  assert.ok(validateInvoice(d2).some((e) => e.includes('date')));
});

test('withholding tax 10.21% is deducted, rounded down', () => {
  const data = base();
  data.withholdingTax = true;
  const inv = buildInvoice(data);
  assert.equal(inv.withholding, 10210); // floor(100000 * 0.1021)
  assert.equal(inv.total, 110000);
  assert.equal(inv.amountDue, 99790);
});

test('text rendering contains all six qualified-invoice elements', () => {
  const data = base();
  data.number = 'INV-2026-001';
  data.items.push({ description: '食品', quantity: 1, unitPrice: 1000, taxRate: 8 });
  const text = renderText(buildInvoice(data));
  assert.match(text, /適格請求書/);
  assert.match(text, /株式会社サンプル/); // (1) seller name
  assert.match(text, /登録番号: T1234567890123/); // (1) registration number
  assert.match(text, /2026年11月28日/); // (2) date
  assert.match(text, /食品 ※/); // (3) reduced-rate mark
  assert.match(text, /10%対象: 対価の額 100,000円/); // (4) per-rate subtotal
  assert.match(text, /8%対象: 対価の額 1,000円 \/ 消費税額 80円/); // (4)+(5)
  assert.match(text, /田中商店 御中/); // (6) buyer name
});

test('HTML rendering is a complete printable page with escaped content', () => {
  const data = base();
  data.buyer.name = 'A&B <商会>';
  const html = renderHtml(buildInvoice(data));
  assert.match(html, /<!DOCTYPE html>/);
  assert.match(html, /登録番号: T1234567890123/);
  assert.match(html, /A&amp;B &lt;商会&gt;/);
  assert.doesNotMatch(html, /A&B <商会>/);
  assert.match(html, /@page \{ size: A4/);
});
