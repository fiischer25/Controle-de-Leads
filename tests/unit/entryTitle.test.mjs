// Descrição dos lançamentos (src/lib/finance.ts → entryTitle): sem "Honorários" na frente das
// parcelas do contrato; despesas e descrições como "Honorários de consultoria" ficam como estão.
// Rodar: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'airos-entry-'));
const out = join(dir, 'finance.mjs');
await build({ entryPoints: [new URL('../../src/lib/finance.ts', import.meta.url).pathname], bundle: true, format: 'esm', outfile: out, logLevel: 'silent' });
const { entryTitle } = await import(out);
rmSync(dir, { recursive: true, force: true });

test('parcelas do contrato sem "Honorários" na frente', () => {
  assert.equal(entryTitle({ kind: 'receita', description: 'Honorários CASA J.D. · Entrada' }), 'CASA J.D. · Entrada');
  assert.equal(entryTitle({ kind: 'receita', description: '  honorarios Casa do Lago · Parcela 2 ' }), 'Casa do Lago · Parcela 2');
  assert.equal(entryTitle({ kind: 'receita', description: 'HONORÁRIOS APTO B.F.' }), 'APTO B.F.');
  // Portal: sem o tipo, são sempre receitas
  assert.equal(entryTitle({ description: 'Honorários CASA S.A. · 1ª parcela' }), 'CASA S.A. · 1ª parcela');
});

test('o resto fica como está', () => {
  assert.equal(entryTitle({ kind: 'despesa', description: 'Honorários do contador' }), 'Honorários do contador');
  assert.equal(entryTitle({ kind: 'receita', description: 'Honorários de consultoria' }), 'Honorários de consultoria');
  assert.equal(entryTitle({ kind: 'receita', description: 'Honorários' }), 'Honorários');
  assert.equal(entryTitle({ kind: 'receita', description: 'CASA J.D. · Entrada' }), 'CASA J.D. · Entrada');
  assert.equal(entryTitle({ kind: 'receita', description: 'Reserva técnica (RT) · Marcenaria' }), 'Reserva técnica (RT) · Marcenaria');
});
