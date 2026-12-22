// Tarefa entregue pelo escritório (src/lib/domain.ts → isTaskSettled / isTaskLate) e faixa de prazo
// (taskBuckets → dueBucket): "Aguardando cliente" e "Aguardando prefeitura" não ficam atrasadas.
// Rodar: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'airos-settled-'));
const entry = join(dir, 'entry.ts');
const root = new URL('../../src/', import.meta.url).pathname;
writeFileSync(entry, `export { isTaskSettled, isTaskLate } from '${root}lib/domain';\nexport { dueBucket } from '${root}components/tasks/taskBuckets';\n`);
const out = join(dir, 'out.mjs');
await build({ entryPoints: [entry], bundle: true, format: 'esm', outfile: out, logLevel: 'silent' });
const { isTaskSettled, isTaskLate, dueBucket } = await import(out);
rmSync(dir, { recursive: true, force: true });

const T = '2026-12-20';
const task = (status, due_date = '2026-12-10') => ({ status, due_date });

test('com o cliente ou na prefeitura conta como entregue: sem atraso', () => {
  assert.deepEqual(['todo', 'doing', 'meeting', 'review', 'paused'].map((s) => isTaskLate(task(s), T)), [true, true, true, true, true]);
  assert.deepEqual(['done', 'waiting', 'city'].map((s) => isTaskLate(task(s), T)), [false, false, false]);
  assert.deepEqual(['done', 'waiting', 'city', 'doing'].map((s) => isTaskSettled({ status: s })), [true, true, true, false]);
  assert.equal(isTaskLate(task('doing', null), T), false, 'sem prazo');
  assert.equal(isTaskLate(task('doing', T), T), false, 'vence hoje não é atraso');
});

test('faixa de prazo: aguardando vai para "sem prazo"', () => {
  assert.equal(dueBucket(task('doing'), T), 'overdue');
  assert.equal(dueBucket(task('waiting'), T), 'nodate');
  assert.equal(dueBucket(task('city', '2026-12-21'), T), 'nodate');
  assert.equal(dueBucket({ due_date: '2026-12-10' }, T), 'overdue', 'sem status: como antes');
});
