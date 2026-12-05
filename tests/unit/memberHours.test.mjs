// Horas da equipe (src/lib/memberHours.ts): mês da pessoa (total, dias, por projeto, por tarefa,
// mês anterior) e comparação de tarefas iguais em projetos diferentes.
// Rodar: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'airos-hours-'));
const out = join(dir, 'memberHours.mjs');
await build({ entryPoints: [new URL('../../src/lib/memberHours.ts', import.meta.url).pathname], bundle: true, format: 'esm', outfile: out, logLevel: 'silent' });
const { memberMonth, sameTaskComparison, taskKey, diffTone, prevMonth } = await import(out);
rmSync(dir, { recursive: true, force: true });

const project = (id, o = {}) => ({ id, name: `Projeto ${id}`, area_m2: null, ...o });
const projects = [project('A', { area_m2: 120 }), project('B', { area_m2: 300 }), project('C')];
const task = (id, project_id, title, o = {}) => ({
  id, project_id, title, phase: 'EP', status: 'done', estimated_hours: null, completed_at: '2026-10-30T12:00:00Z', updated_at: '2026-10-30T12:00:00Z', ...o,
});
const tasks = [
  task('a1', 'A', 'Levantamento cadastral', { estimated_hours: 8 }),
  task('b1', 'B', 'levantamento  Cadastral ', { estimated_hours: 12 }),
  task('c1', 'C', 'Levantamento cadastral', { status: 'doing', completed_at: null }),
  task('c2', 'C', 'Levantamento Cadastral'),
  task('a2', 'A', 'Planta de layout'),
  task('b2', 'B', 'Memorial descritivo'),
];
// Horário local ao meio-dia para não mudar de dia com o fuso
let n = 0;
const e = (task_id, user_id, day, minutes) => ({ id: `e${++n}`, task_id, user_id, started_at: new Date(`${day}T12:00:00`).toISOString(), ended_at: 'x', minutes, note: null, created_at: '' });
const entries = [
  e('a1', 'ana', '2026-10-05', 240),
  e('a1', 'ana', '2026-10-06', 120), // ana: 6h no levantamento A
  e('b1', 'ana', '2026-11-03', 300),
  e('b1', 'ana', '2026-11-04', 180), // ana: 8h no levantamento B
  e('c1', 'ana', '2026-11-04', 60), // em andamento
  e('a2', 'ana', '2026-11-10', 90),
  e('c2', 'beto', '2026-11-05', 120), // beto fez o levantamento sozinho em outra tarefa do projeto C
  e('a1', 'beto', '2026-10-07', 60), // e ajudou a ana no levantamento A (tarefa dividida)
  e('b2', 'beto', '2026-11-12', 200),
];

test('mês da pessoa: total, dias, média, por projeto, por tarefa e mês anterior', () => {
  const m = memberMonth({ entries, tasks, projects, userId: 'ana', month: '2026-11' });
  assert.equal(m.minutes, 300 + 180 + 60 + 90);
  assert.equal(m.prevMinutes, 360);
  assert.equal(m.days, 3);
  assert.equal(m.avgPerDay, 630 / 3);
  assert.deepEqual(m.projects.map((p) => [p.project.id, p.minutes]), [['B', 480], ['A', 90], ['C', 60]]);
  assert.deepEqual(m.byDay.map((d) => [d.day, d.minutes]), [['2026-11-03', 300], ['2026-11-04', 240], ['2026-11-10', 90]]);
  const b1 = m.tasks[0];
  assert.equal(b1.task.id, 'b1');
  assert.deepEqual([b1.minutes, b1.total, b1.teamTotal, b1.estimated, b1.days], [480, 480, 480, 720, 2]);
  const a1 = memberMonth({ entries, tasks, projects, userId: 'ana', month: '2026-10' }).tasks[0];
  assert.deepEqual([a1.task.id, a1.minutes, a1.total, a1.teamTotal], ['a1', 360, 360, 420], 'equipe inclui a ajuda do beto');
  // Outra pessoa e mês sem nada
  assert.equal(memberMonth({ entries, tasks, projects, userId: 'beto', month: '2026-11' }).minutes, 320);
  const empty = memberMonth({ entries, tasks, projects, userId: 'ana', month: '2026-09' });
  assert.deepEqual([empty.minutes, empty.days, empty.avgPerDay, empty.tasks.length], [0, 0, 0, 0]);
});

test('cronômetro rodando conta até agora', () => {
  const now = new Date('2026-11-20T15:00:00').getTime();
  const running = { id: 'r', task_id: 'a2', user_id: 'ana', started_at: new Date('2026-11-20T14:00:00').toISOString(), ended_at: null, minutes: 0, note: null, created_at: '' };
  const m = memberMonth({ entries: [running], tasks, projects, userId: 'ana', month: '2026-11', now });
  assert.equal(Math.round(m.minutes), 60);
});

test('tarefas iguais: agrupa pelo nome, média da pessoa e da equipe só com concluídas', () => {
  const g = sameTaskComparison({ entries, tasks, projects, userId: 'ana' });
  assert.deepEqual(g.map((x) => x.key), ['levantamento cadastral'], 'tarefa feita uma vez só não entra');
  const lev = g[0];
  assert.equal(lev.mine.length, 3);
  assert.equal(lev.myAvg, (360 + 480) / 2, 'em andamento fica fora da média');
  // Equipe: só o levantamento que o beto fez sozinho (a tarefa A, dividida com a ana, não conta)
  assert.deepEqual(lev.others.map((o) => o.task.id), ['c2']);
  assert.equal(lev.teamAvg, 120);
  assert.equal(lev.diff, 420 / 120 - 1);
  assert.deepEqual(lev.mine.find((o) => o.task.id === 'a1').sharedWith, ['beto']);
  assert.deepEqual(lev.mine.find((o) => o.task.id === 'b1').sharedWith, []);
  assert.equal(diffTone(lev.diff), 'slower');
  assert.deepEqual(lev.range, [60, 480]);
  assert.equal(lev.estimated, 10 * 60);
  assert.ok(lev.doneOnly);
  // Do ponto de vista do Beto
  const beto = sameTaskComparison({ entries, tasks, projects, userId: 'beto' });
  assert.equal(beto[0].myAvg, 90);
  // Para o beto, a ana conta nas tarefas B (concluída) e C1 (em andamento, fora da média)
  assert.deepEqual(beto[0].others.map((o) => o.task.id).sort(), ['b1', 'c1']);
  assert.equal(beto[0].teamAvg, 480);
  assert.equal(diffTone(beto[0].diff), 'faster');
  // Só desde um dia
  const since = sameTaskComparison({ entries, tasks, projects, userId: 'ana', since: '2026-11-01' })[0];
  assert.deepEqual(since.mine.map((o) => o.task.id).sort(), ['b1', 'c1']);
});

test('sem concluídas, a média usa as em andamento; tarefa única não entra', () => {
  const t = [task('x1', 'A', 'Render', { status: 'doing' }), task('x2', 'B', 'Render', { status: 'todo' }), task('y', 'A', 'Única')];
  const en = [e('x1', 'ana', '2026-11-01', 100), e('x2', 'ana', '2026-11-02', 200), e('y', 'ana', '2026-11-02', 50)];
  const g = sameTaskComparison({ entries: en, tasks: t, projects, userId: 'ana' });
  assert.equal(g.length, 1);
  assert.equal(g[0].doneOnly, false);
  assert.equal(g[0].myAvg, 150);
  assert.equal(g[0].teamAvg, null);
  assert.equal(diffTone(g[0].diff), null);
});

test('auxiliares', () => {
  assert.equal(taskKey('  Levantamento   CADASTRAL '), 'levantamento cadastral');
  assert.equal(taskKey('Reunião técnica'), 'reuniao tecnica');
  assert.equal(prevMonth('2026-01'), '2025-12');
  assert.equal(prevMonth('2026-11'), '2026-10');
  assert.deepEqual([diffTone(-0.1), diffTone(0.14), diffTone(-0.2), diffTone(0.3)], ['even', 'even', 'faster', 'slower']);
});

test('a mesma tarefa dividida por duas pessoas não é comparação', () => {
  const t = [task('s1', 'A', 'Modelagem 3D')];
  const en = [e('s1', 'ana', '2026-11-01', 200), e('s1', 'beto', '2026-11-01', 200)];
  assert.deepEqual(sameTaskComparison({ entries: en, tasks: t, projects, userId: 'ana' }), []);
});
