#!/usr/bin/env node
// invoice-jp CLI: read invoice data (JSON or CSV) and print a Japanese
// qualified invoice (適格請求書) as text or printable HTML. Fully offline.

import { readFileSync, writeFileSync } from 'node:fs';
import { buildInvoice, renderText, renderHtml } from './invoice.js';
import { invoiceFromCsv } from './csv.js';

const USAGE = `invoice-jp — generate a Japanese qualified invoice (適格請求書) from JSON or CSV data

Usage:
  invoice-jp <input.json|input.csv> [--format text|html] [--out <file>]
  invoice-jp - [--format text|html]          read data from stdin (JSON)

Options:
  --format <text|html>   output format (default: text)
  --out <file>           write to a file instead of stdout
  --help                 show this help

Input format is detected by file extension (.json / .csv); stdin is JSON.
Data problems are reported as a list and the command exits with code 1.`;

function parseArgs(argv) {
  const args = { input: null, format: 'text', out: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--help' || a === '-h') {
      console.log(USAGE);
      process.exit(0);
    } else if (a === '--format') {
      args.format = argv[++i];
      if (!['text', 'html'].includes(args.format)) {
        console.error(`error: --format must be "text" or "html"`);
        process.exit(2);
      }
    } else if (a === '--out' || a === '-o') {
      args.out = argv[++i];
      if (!args.out) {
        console.error('error: --out needs a file path');
        process.exit(2);
      }
    } else if (a.startsWith('-') && a !== '-') {
      console.error(`error: unknown option "${a}"\n\n${USAGE}`);
      process.exit(2);
    } else if (args.input === null) {
      args.input = a;
    } else {
      console.error(`error: unexpected argument "${a}"`);
      process.exit(2);
    }
  }
  return args;
}

function readInput(args) {
  if (args.input === null) {
    console.error(`error: no input file given\n\n${USAGE}`);
    process.exit(2);
  }
  if (args.input === '-') {
    return { text: readFileSync(0, 'utf8'), kind: 'json' };
  }
  let text;
  try {
    text = readFileSync(args.input, 'utf8');
  } catch (e) {
    console.error(`error: cannot read "${args.input}": ${e.message}`);
    process.exit(1);
  }
  const lower = args.input.toLowerCase();
  if (lower.endsWith('.json')) return { text, kind: 'json' };
  if (lower.endsWith('.csv')) return { text, kind: 'csv' };
  console.error(`error: cannot tell input format from "${args.input}" (use a .json or .csv file)`);
  process.exit(2);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const { text, kind } = readInput(args);

  let data;
  try {
    data = kind === 'json' ? JSON.parse(text) : invoiceFromCsv(text);
  } catch (e) {
    console.error(`error: failed to parse ${kind.toUpperCase()} input: ${e.message}`);
    process.exit(1);
  }

  let invoice;
  try {
    invoice = buildInvoice(data);
  } catch (e) {
    console.error(`error: ${e.message}`);
    process.exit(1);
  }

  const output = args.format === 'html' ? renderHtml(invoice) : renderText(invoice);
  if (args.out) {
    writeFileSync(args.out, output, 'utf8');
    console.error(`wrote ${args.out}`);
  } else {
    process.stdout.write(output);
  }
}

main();
