// Ajuste forçado de saldo e caixa do escritório (src/lib/finance.ts → forcedOpeningBalance, officeCashTotals).
// Rodar: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'airos-cash-'));
const out = join(dir, 'finance.mjs');
await build({ entryPoints: [new URL('../../src/lib/finance.ts', import.meta.url).pathname], bundle: true, format: 'esm', outfile: out, logLevel: 'silent' });
const { forcedOpeningBalance, officeCashTotals } = await import(out);
rmSync(dir, { recursive: true, force: true });

test('ajuste forçado: o saldo inicial muda pela diferença entre o real e o do sistema', () => {
  // Sistema mostra 52.340,55 com saldo inicial 10.000; real 40.000 → saldo inicial −2.340,55
  assert.equal(forcedOpeningBalance(10000, 52340.55, 40000), -2340.55);
  assert.equal(forcedOpeningBalance(0, 38000.1, 40000), 1999.9);
  assert.equal(forcedOpeningBalance(500, 40000, 40000), 500);
});

const months = [
  { key: '2026-10', value: 1500.1 },
  { key: '2026-11', value: -800 },
  { key: '2026-12', value: 2300.2 },
  { key: '2027-01', value: 1000 },
  { key: '2027-02', value: -250.5 },
];

test('caixa do escritório: sobra do mês, do ano e acumulado até o mês escolhido', () => {
  assert.deepEqual(officeCashTotals(months, '2027-02'), { month: -250.5, year: 749.5, total: 3749.8 });
  assert.deepEqual(officeCashTotals(months, '2026-12'), { month: 2300.2, year: 3000.3, total: 3000.3 });
});

test('caixa do escritório: meses depois do escolhido não entram', () => {
  assert.deepEqual(officeCashTotals(months, '2026-10'), { month: 1500.1, year: 1500.1, total: 1500.1 });
  assert.deepEqual(officeCashTotals([], '2026-10'), { month: 0, year: 0, total: 0 });
});
