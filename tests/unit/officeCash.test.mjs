// Ajuste de saldo e caixa do escritório (src/lib/finance.ts → balanceAdjustment, officeCashTotals).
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
const { balanceAdjustment, officeCashTotals } = await import(out);
rmSync(dir, { recursive: true, force: true });

test('ajuste de saldo: sistema acima do real vira uma saída (pró-labore)', () => {
  assert.deepEqual(balanceAdjustment(52340.55, 40000), { kind: 'despesa', amount: 12340.55 });
});

test('ajuste de saldo: sistema abaixo do real vira uma entrada', () => {
  assert.deepEqual(balanceAdjustment(38000.1, 40000), { kind: 'receita', amount: 1999.9 });
});

test('ajuste de saldo: igual (até os centavos) não lança nada', () => {
  assert.equal(balanceAdjustment(40000.001, 40000), null);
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
