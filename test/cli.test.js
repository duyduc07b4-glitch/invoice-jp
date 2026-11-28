import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'src', 'cli.js');
const run = (...args) => execFileSync('node', [cli, ...args], { encoding: 'utf8' });
const runFail = (...args) => spawnSync('node', [cli, ...args], { encoding: 'utf8' });

test('CLI renders the JSON sample as text', () => {
  const out = run(path.join(root, 'examples', 'sample.json'));
  assert.match(out, /適格請求書/);
  assert.match(out, /登録番号: T1234567890123/);
  assert.match(out, /合計（税込）: 124,034円/);
});

test('CLI renders the CSV sample identically', () => {
  const fromCsv = run(path.join(root, 'examples', 'sample.csv'));
  const fromJson = run(path.join(root, 'examples', 'sample.json'));
  assert.equal(fromCsv, fromJson);
});

test('CLI --format html outputs a full HTML page', () => {
  const out = run(path.join(root, 'examples', 'sample.json'), '--format', 'html');
  assert.match(out, /<!DOCTYPE html>/);
  assert.match(out, /10%対象（標準税率）/);
  assert.match(out, /8%対象（軽減税率）/);
});

test('CLI rejects an invoice with a bad registration number (exit 1, clear message)', () => {
  const bad = JSON.stringify({
    seller: { name: 'S', registrationNumber: 'T123' },
    buyer: { name: 'B' },
    date: '2026-11-28',
    items: [{ description: 'x', quantity: 1, unitPrice: 100, taxRate: 10 }],
  });
  const r = spawnSync('node', [cli, '-'], { input: bad, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /registrationNumber/);
});

test('CLI rejects malformed JSON with a clear message', () => {
  const r = spawnSync('node', [cli, '-'], { input: '{oops', encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /failed to parse JSON/);
});

test('CLI --help prints usage', () => {
  assert.match(run('--help'), /invoice-jp/);
});

test('CLI with no input exits non-zero', () => {
  const r = runFail();
  assert.notEqual(r.status, 0);
});
