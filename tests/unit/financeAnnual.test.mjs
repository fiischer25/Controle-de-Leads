// Relatório anual (src/lib/financeAnnual.ts): regime de caixa, acumulado, previsto em aberto.
// Rodar: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'airos-annual-'));
const out = join(dir, 'financeAnnual.mjs');
await build({ entryPoints: [new URL('../../src/lib/financeAnnual.ts', import.meta.url).pathname], bundle: true, format: 'esm', outfile: out, logLevel: 'silent' });
const { annualReport, compactMoney, niceScale } = await import(out);
rmSync(dir, { recursive: true, force: true });

let n = 0;
const e = (kind, amount, due_date, paid_at = null, category_id = null) => ({ id: `e${++n}`, kind, amount, due_date, paid_at, category_id });
const entries = [
  e('receita', 10000, '2026-01-10', '2026-01-12', 'hon'),
  e('despesa', 4000.5, '2026-01-05', '2026-01-05', 'alu'),
  // Paga em fevereiro: entra em fevereiro (regime de caixa), mesmo vencendo em janeiro
  e('despesa', 3000, '2026-01-31', '2026-02-02', 'pro'),
  e('receita', 2500.25, '2026-03-15', '2026-03-15', 'hon'),
  e('transferencia', 9999, '2026-03-01', '2026-03-01'),
  // Outro ano: fora
  e('receita', 7000, '2025-12-20', '2025-12-20', 'hon'),
  e('despesa', 100, '2027-01-03', '2027-01-03', 'alu'),
  // Em aberto: vencido antes do mês atual (fora do previsto), no mês atual e depois (previsto)
  e('receita', 800, '2026-02-10'),
  e('receita', 1200, '2026-03-20'),
  e('despesa', 500, '2026-06-01'),
];

test('entradas e saídas de cada mês pela data do pagamento; transferências e outros anos fora', () => {
  const r = annualReport(entries, 2026, '2026-03-18');
  assert.equal(r.months.length, 12);
  assert.deepEqual(
    r.months.slice(0, 3).map((m) => [m.key, m.in, m.out, m.result, m.cumulative]),
    [
      ['2026-01', 10000, 4000.5, 5999.5, 5999.5],
      ['2026-02', 0, 3000, -3000, 2999.5],
      ['2026-03', 2500.25, 0, 2500.25, 5499.75],
    ],
  );
  assert.deepEqual(r.totals, { in: 12500.25, out: 7000.5, result: 5499.75, openIn: 1200, openOut: 500 });
});

test('previsto: só o que vence do mês atual em diante; meses futuros marcados', () => {
  const r = annualReport(entries, 2026, '2026-03-18');
  assert.equal(r.months[1].openIn, 0, 'vencido de fevereiro não entra no previsto');
  assert.equal(r.months[2].openIn, 1200);
  assert.equal(r.months[5].openOut, 500);
  assert.deepEqual(r.months.map((m) => m.future).indexOf(true), 3);
});

test('melhor e pior mês e categorias do ano', () => {
  const r = annualReport(entries, 2026, '2026-03-18');
  assert.equal(r.best.key, '2026-01');
  assert.equal(r.worst.key, '2026-02');
  assert.deepEqual(r.income, [{ id: 'hon', value: 12500.25 }]);
  assert.deepEqual(r.expense, [
    { id: 'alu', value: 4000.5 },
    { id: 'pro', value: 3000 },
  ]);
});

test('ano sem lançamentos', () => {
  const r = annualReport(entries, 2024, '2026-03-18');
  assert.equal(r.totals.in, 0);
  assert.equal(r.best, null);
  assert.equal(r.worst, null);
  assert.ok(r.months.every((m) => !m.future));
});

test('eixo: escala arredondada e valores curtos', () => {
  assert.deepEqual(niceScale(83000), { max: 100000, step: 25000 });
  assert.deepEqual(niceScale(0), { max: 1, step: 0.25 });
  assert.equal(compactMoney(25000), '25 mil');
  assert.equal(compactMoney(-1500), '−1,5 mil');
  assert.equal(compactMoney(1250000), '1,3 mi');
  assert.equal(compactMoney(850), '850');
});
