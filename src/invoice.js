// invoice-jp core: validate invoice data, compute Japanese consumption tax
// per rate group (the statutory 適格請求書 / qualified-invoice method), and
// render a qualified invoice as plain text or printable HTML.
//
// Tax rules implemented (消費税法・インボイス制度):
// - Line amounts are tax-exclusive (税抜). Items are grouped by tax rate
// (10% standard, 8% reduced 軽減税率).
// - Consumption tax is computed ONCE per rate group per invoice on the
// group subtotal, rounded DOWN (切り捨て) to whole yen — never per line.
// - A qualified invoice must show: seller name + registration number
// (登録番号, "T" + 13 digits), transaction date, item descriptions
// (reduced-rate items marked ※), per-rate subtotals + applicable rates,
// per-rate tax amounts, and the buyer's name.

export const REGISTRATION_NUMBER_RE = /^T\d{13}$/;
export const SUPPORTED_RATES = [8, 10];

const isNonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;

/**
* Validate raw invoice data. Returns an array of human-readable problems
* (empty when the data is valid). Never throws.
*/
export function validateInvoice(data) {
const errors = [];
if (data === null || typeof data!== 'object' || Array.isArray(data)) {
return ['invoice data must be an object'];
}

// --- seller ---
const seller = data.seller;
if (seller === null || typeof seller!== 'object') {
errors.push('seller is required (object with name and registrationNumber)');
} else {
if (!isNonEmptyString(seller.name)) errors.push('seller.name is required');
if (!isNonEmptyString(seller.registrationNumber)) {
errors.push('seller.registrationNumber is required (T + 13 digits)');
} else if (!REGISTRATION_NUMBER_RE.test(seller.registrationNumber.trim())) {
errors.push(
`seller.registrationNumber "${seller.registrationNumber}" is invalid: must be "T" followed by exactly 13 digits`,
);
}
}

// --- buyer ---
const buyer = data.buyer;
if (buyer === null || typeof buyer!== 'object') {
errors.push('buyer is required (object with name)');
} else if (!isNonEmptyString(buyer.name)) {
errors.push('buyer.name is required');
}

// --- date ---
if (!isNonEmptyString(data.date)) {
errors.push('date is required (YYYY-MM-DD)');
} else if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date.trim())) {
errors.push(`date "${data.date}" is invalid: use YYYY-MM-DD`);
} else {
const [y, m, d] = data.date.trim().split('-').map(Number);
const dt = new Date(Date.UTC(y, m - 1, d));
if (dt.getUTCFullYear()!== y || dt.getUTCMonth()!== m - 1 || dt.getUTCDate()!== d) {
errors.push(`date "${data.date}" is not a real calendar date`);
}
}

// --- items ---
if (!Array.isArray(data.items) || data.items.length === 0) {
errors.push('items is required (non-empty array)');
} else {
data.items.forEach((item, i) => {
const at = `items[${i}]`;
if (item === null || typeof item!== 'object') {
errors.push(`${at} must be an object`);
return;
}
if (!isNonEmptyString(item.description)) errors.push(`${at}.description is required`);
if (typeof item.quantity!== 'number' ||!Number.isFinite(item.quantity) || item.quantity <= 0) {
errors.push(`${at}.quantity must be a number greater than 0`);
}
if (typeof item.unitPrice!== 'number' ||!Number.isFinite(item.unitPrice) || item.unitPrice < 0) {
errors.push(`${at}.unitPrice must be a number of yen (0 or more)`);
} else if (!Number.isInteger(item.unitPrice)) {
errors.push(`${at}.unitPrice must be a whole number of yen`);
}
if (!SUPPORTED_RATES.includes(item.taxRate)) {
errors.push(`${at}.taxRate must be 8 or 10`);
}
});
}

if (data.withholdingTax!== undefined && typeof data.withholdingTax!== 'boolean') {
errors.push('withholdingTax must be true or false');
}

return errors;
}

/**
* Validate and compute totals. Throws an Error listing every problem when
* the data is invalid. Returns a normalized invoice object:
* { seller, buyer, date, number, notes, withholdingTax,
* lines: [{description, quantity, unitPrice, taxRate, amount, reduced}],
* groups: [{taxRate, subtotal, tax}], subtotal, taxTotal,
* withholding, total, amountDue}
* All money values are whole yen except intermediate group subtotals when
* fractional quantities are used; tax is always whole yen (rounded down).
*/
export function buildInvoice(data) {
const errors = validateInvoice(data);
if (errors.length > 0) {
const err = new Error(`invalid invoice data:\n${errors.map((e) => ` - ${e}`).join('\n')}`);
err.validationErrors = errors;
throw err;
}

const lines = data.items.map((item) => ({
description: item.description.trim(),
quantity: item.quantity,
unitPrice: item.unitPrice,
taxRate: item.taxRate,
amount: item.quantity * item.unitPrice,
reduced: item.taxRate === 8,
}));

// Group by tax rate; tax computed once per group, rounded down (切り捨て).
const byRate = new Map();
for (const line of lines) {
if (!byRate.has(line.taxRate)) byRate.set(line.taxRate, 0);
byRate.set(line.taxRate, byRate.get(line.taxRate) + line.amount);
}
const groups = [...byRate.entries()]
.sort((a, b) => b[0] - a[0])
.map(([taxRate, subtotal]) => ({
taxRate,
subtotal,
tax: Math.floor((subtotal * taxRate) / 100),
}));

const subtotal = groups.reduce((s, g) => s + g.subtotal, 0);
const taxTotal = groups.reduce((s, g) => s + g.tax, 0);
const total = subtotal + taxTotal;

// Optional withholding income tax (源泉徴収) 10.21% on the tax-exclusive
// total, rounded down — common for freelancer fees (報酬・料金).
const withholdingTax = data.withholdingTax === true;
const withholding = withholdingTax? Math.floor(subtotal * 0.1021): 0;

return {
seller: {
name: data.seller.name.trim(),
registrationNumber: data.seller.registrationNumber.trim(),
address: isNonEmptyString(data.seller.address)? data.seller.address.trim(): null,
tel: isNonEmptyString(data.seller.tel)? data.seller.tel.trim(): null,
},
buyer: { name: data.buyer.name.trim()},
date: data.date.trim(),
number: isNonEmptyString(data.number)? data.number.trim(): null,
notes: isNonEmptyString(data.notes)? data.notes.trim(): null,
withholdingTax,
lines,
groups,
subtotal,
taxTotal,
withholding,
total,
amountDue: total - withholding,
};
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

export const fmtYen = (n) => {
const v = Number.isInteger(n)? n: Math.round(n);
return `${v.toLocaleString('en-US')}円`;
};

const fmtQty = (q) => (Number.isInteger(q)? String(q): String(q));

function japaneseDate(iso) {
const [y, m, d] = iso.split('-').map(Number);
return `${y}年${m}月${d}日`;
}

/** Render the qualified invoice as plain text (Japanese layout). */
export function renderText(inv) {
const out = [];
out.push('請　求　書（適格請求書）');
out.push('');
if (inv.number) out.push(`請求書番号: ${inv.number}`);
out.push(`発行日: ${japaneseDate(inv.date)}`);
out.push('');
out.push(`${inv.buyer.name} 御中`);
out.push('');
out.push(`請求元: ${inv.seller.name}`);
out.push(`登録番号: ${inv.seller.registrationNumber}`);
if (inv.seller.address) out.push(`住所: ${inv.seller.address}`);
if (inv.seller.tel) out.push(`電話: ${inv.seller.tel}`);
out.push('');
out.push('【取引内容】');
for (const line of inv.lines) {
const mark = line.reduced? ' ※': '';
out.push(
`- ${line.description}${mark} / 数量 ${fmtQty(line.quantity)} / 単価 ${fmtYen(line.unitPrice)} / 金額 ${fmtYen(line.amount)}`,
);
}
out.push('※は軽減税率（8%）対象品目です。');
out.push('');
out.push('【税率ごとの対価の額・消費税額】');
for (const g of inv.groups) {
out.push(`${g.taxRate}%対象: 対価の額 ${fmtYen(g.subtotal)} / 消費税額 ${fmtYen(g.tax)}`);
}
out.push('');
out.push(`小計（税抜）: ${fmtYen(inv.subtotal)}`);
out.push(`消費税合計: ${fmtYen(inv.taxTotal)}`);
out.push(`合計（税込）: ${fmtYen(inv.total)}`);
if (inv.withholdingTax) {
out.push(`源泉徴収税額（10.21%）: ▲${fmtYen(inv.withholding)}`);
out.push(`お支払金額: ${fmtYen(inv.amountDue)}`);
}
if (inv.notes) {
out.push('');
out.push(`備考: ${inv.notes}`);
}
return out.join('\n') + '\n';
}

const esc = (s) =>
String(s)
.replaceAll('&', '&amp;')
.replaceAll('<', '&lt;')
.replaceAll('>', '&gt;')
.replaceAll('"', '&quot;');

/** Render the qualified invoice as a simple printable HTML page (A4). */
export function renderHtml(inv) {
const lineRows = inv.lines
.map(
(l) =>
`<tr><td>${esc(l.description)}${l.reduced? ' ※': ''}</td>` +
`<td class="n">${fmtQty(l.quantity)}</td>` +
`<td class="n">${fmtYen(l.unitPrice)}</td>` +
`<td class="n">${l.taxRate}%</td>` +
`<td class="n">${fmtYen(l.amount)}</td></tr>`,
)
.join('\n');
const groupRows = inv.groups
.map(
(g) =>
`<tr><td>${g.taxRate}%対象（${g.taxRate === 8? '軽減税率': '標準税率'}）</td>` +
`<td class="n">${fmtYen(g.subtotal)}</td>` +
`<td class="n">${fmtYen(g.tax)}</td></tr>`,
)
.join('\n');
const withholdingRows = inv.withholdingTax
? `<tr><td>源泉徴収税額（10.21%）</td><td class="n">▲${fmtYen(inv.withholding)}</td></tr>\n` +
`<tr class="due"><td>お支払金額</td><td class="n">${fmtYen(inv.amountDue)}</td></tr>`
: '';

return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<title>請求書${inv.number? ` ${esc(inv.number)}`: ''}</title>
<style>
@page { size: A4; margin: 18mm;}
body { font-family: "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif; color: #111;}
h1 { font-size: 20px; text-align: center; letter-spacing:.3em;}
.meta { text-align: right;}
.buyer { font-size: 16px; margin: 24px 0 4px;}
.seller { margin-top: 16px;}
table { border-collapse: collapse; width: 100%; margin: 16px 0;}
th, td { border: 1px solid #555; padding: 6px 8px; font-size: 13px;}
th { background: #eee;}
td.n { text-align: right;}
.totals td:first-child { font-weight: bold; width: 70%;}
.due td { font-size: 15px;}
.note { font-size: 12px; color: #333;}
</style>
</head>
<body>
<h1>請求書（適格請求書）</h1>
<div class="meta">
${inv.number? `<div>請求書番号: ${esc(inv.number)}</div>`: ''}
<div>発行日: ${japaneseDate(inv.date)}</div>
</div>
<div class="buyer">${esc(inv.buyer.name)} 御中</div>
<div class="seller">
<div>請求元: ${esc(inv.seller.name)}</div>
<div>登録番号: ${esc(inv.seller.registrationNumber)}</div>
${inv.seller.address? `<div>住所: ${esc(inv.seller.address)}</div>`: ''}
${inv.seller.tel? `<div>電話: ${esc(inv.seller.tel)}</div>`: ''}
</div>
<table>
<thead><tr><th>品目</th><th>数量</th><th>単価</th><th>税率</th><th>金額（税抜）</th></tr></thead>
<tbody>
${lineRows}
</tbody>
</table>
<p class="note">※は軽減税率（8%）対象品目です。</p>
<table>
<thead><tr><th>税率区分</th><th>対価の額（税抜）</th><th>消費税額</th></tr></thead>
<tbody>
${groupRows}
</tbody>
</table>
<table class="totals">
<tr><td>小計（税抜）</td><td class="n">${fmtYen(inv.subtotal)}</td></tr>
<tr><td>消費税合計</td><td class="n">${fmtYen(inv.taxTotal)}</td></tr>
<tr><td>合計（税込）</td><td class="n">${fmtYen(inv.total)}</td></tr>
${withholdingRows}
</table>
${inv.notes? `<p class="note">備考: ${esc(inv.notes)}</p>`: ''}
</body>
</html>
`;
}
