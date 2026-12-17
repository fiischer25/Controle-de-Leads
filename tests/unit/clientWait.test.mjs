// Aguardando retorno do cliente (src/lib/clientWait.ts): período em aberto, dias com o cliente,
// abrir e fechar períodos e o tempo de cada etapa.
// Rodar: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'airos-wait-'));
const out = join(dir, 'clientWait.mjs');
await build({ entryPoints: [new URL('../../src/lib/clientWait.ts', import.meta.url).pathname], bundle: true, format: 'esm', outfile: out, logLevel: 'silent' });
const w = await import(out);
rmSync(dir, { recursive: true, force: true });

test('abrir e fechar o período com o cliente', () => {
  let waits = w.startWait([], 'EP - Estudo Preliminar', '2026-10-01');
  assert.deepEqual(w.openWait(waits), { phase: 'EP - Estudo Preliminar', started_at: '2026-10-01', ended_at: null });
  assert.equal(w.waitDays(w.openWait(waits), '2026-10-13'), 12);
  waits = w.endWaits(waits, '2026-10-09');
  assert.equal(w.openWait(waits), null);
  assert.equal(w.waitDays(waits[0], '2026-11-30'), 8, 'fechado não cresce mais');
  // Nova espera fecha a anterior que tenha ficado aberta
  waits = w.startWait(w.startWait(waits, 'AP - Anteprojeto', '2026-10-20'), 'AP - Anteprojeto', '2026-10-25');
  assert.deepEqual(waits.map((x) => x.ended_at), ['2026-10-09', '2026-10-25', null]);
});

test('tempo com o cliente por etapa e no projeto', () => {
  const waits = [
    { phase: 'EP', started_at: '2026-09-01', ended_at: '2026-09-11' },
    { phase: 'EP', started_at: '2026-09-20', ended_at: '2026-09-25' },
    { phase: 'AP', started_at: '2026-10-28', ended_at: null },
  ];
  const by = w.waitsByPhase(waits, '2026-11-03');
  assert.deepEqual(by.EP, { days: 15, times: 2, open: false, openDays: 0 });
  assert.deepEqual(by.AP, { days: 6, times: 1, open: true, openDays: 6 });
  assert.equal(w.totalWaitDays(waits, '2026-11-03'), 21);
  assert.equal(w.totalWaitDays(undefined, '2026-11-03'), 0);
});

test('textos de dias', () => {
  assert.equal(w.sinceLabel(0), 'desde hoje');
  assert.equal(w.sinceLabel(1), 'há 1 dia');
  assert.equal(w.sinceLabel(9), 'há 9 dias');
  assert.equal(w.daysLabel(0), 'menos de 1 dia');
  assert.equal(w.daysLabel(1), '1 dia');
  assert.equal(w.daysLabel(15), '15 dias');
});

test('pausa: abre ao entrar em pausado, fecha ao sair, sem misturar com o tempo do cliente', () => {
  let waits = w.startWait([], 'EP', '2026-10-01');
  waits = w.endWaits(waits, '2026-10-31'); // 30 dias com o cliente no EP
  // Entrou em pausa no AP
  waits = w.pauseTransition(waits, 'pausado', 'AP', '2026-11-05');
  assert.deepEqual(waits.at(-1), { phase: 'AP', started_at: '2026-11-05', ended_at: null, kind: 'pause' });
  assert.equal(w.pauseTransition(waits, 'pausado', 'AP', '2026-11-06'), null, 'já em pausa');
  assert.equal(w.openWait(waits), null, 'pausa não é espera do cliente');
  assert.equal(w.openWait(waits, 'pause').phase, 'AP');
  // Cliente analisando enquanto pausado não fecha a pausa
  const withClient = w.startWait(waits, 'AP', '2026-11-07');
  assert.equal(w.openWait(withClient, 'pause').phase, 'AP');
  // Saiu da pausa
  waits = w.pauseTransition(waits, 'em_andamento', 'AP', '2026-11-12');
  assert.equal(w.openWait(waits, 'pause'), null);
  assert.equal(w.pauseTransition(waits, 'em_andamento', 'AP', '2026-11-13'), null, 'nada muda');
  assert.equal(w.totalWaitDays(waits, '2026-12-01'), 30);
  assert.equal(w.totalWaitDays(waits, '2026-12-01', 'pause'), 7);
  assert.deepEqual(Object.keys(w.waitsByPhase(waits, '2026-12-01')), ['EP']);
  assert.deepEqual(Object.keys(w.waitsByPhase(waits, '2026-12-01', 'pause')), ['AP']);
});

test('tempo parado por etapa: cliente e pausa, na ordem das etapas, totais e parte do projeto', () => {
  const waits = [
    { phase: 'AP', started_at: '2026-11-05', ended_at: '2026-11-12', kind: 'pause' },
    { phase: 'EP', started_at: '2026-10-01', ended_at: '2026-10-21' },
    { phase: 'EP', started_at: '2026-10-25', ended_at: '2026-11-04' },
    { phase: 'Etapa antiga', started_at: '2026-09-01', ended_at: '2026-09-03' },
    { phase: 'AP', started_at: '2026-11-20', ended_at: null },
  ];
  const s = w.stopSummary(waits, '2026-11-30', ['LV', 'EP', 'AP'], { start_date: '2026-08-31' });
  assert.deepEqual(s.rows.map((r) => [r.phase, r.client?.days ?? 0, r.pause?.days ?? 0, r.days]), [
    ['EP', 30, 0, 30],
    ['AP', 10, 7, 17],
    ['Etapa antiga', 2, 0, 2],
  ]);
  assert.equal(s.rows[0].client.times, 2);
  assert.ok(s.rows[1].client.open, 'AP ainda com o cliente');
  assert.deepEqual([s.clientDays, s.pauseDays, s.days, s.projectDays], [42, 7, 49, 91]);
  assert.equal(s.share, 49 / 91);
  // Projeto concluído conta até a conclusão; sem nada parado, sem linhas
  assert.equal(w.stopSummary(waits, '2026-11-30', [], { start_date: '2026-08-31', completed_at: '2026-10-30T15:00:00Z' }).projectDays, 60);
  assert.deepEqual(w.stopSummary([], '2026-11-30').rows, []);
});

test('pausa do cliente: tipo próprio, troca de tipo mantém o início, fecha ao retomar', () => {
  let waits = w.pauseTransition([], 'pausado', 'EP', '2026-11-01', 'client_pause');
  assert.deepEqual(waits, [{ phase: 'EP', started_at: '2026-11-01', ended_at: null, kind: 'client_pause' }]);
  assert.equal(w.openPause(waits).kind, 'client_pause');
  assert.equal(w.openWait(waits, 'pause'), null);
  assert.equal(w.pauseTransition(waits, 'pausado', 'EP', '2026-11-02', 'client_pause'), null, 'já pausado assim');
  // Era interna: vira do cliente desde o início (e volta)
  const internal = w.setPauseKind(waits, 'pause');
  assert.deepEqual(internal[0], { phase: 'EP', started_at: '2026-11-01', ended_at: null, kind: 'pause' });
  assert.equal(w.pauseTransition(internal, 'pausado', 'EP', '2026-11-03', 'client_pause')[0].kind, 'client_pause');
  // Retomou: fecha
  waits = w.pauseTransition(waits, 'em_andamento', 'EP', '2026-11-11');
  assert.equal(w.openPause(waits), null);
  const s = w.stopSummary([...waits, { phase: 'EP', started_at: '2026-10-01', ended_at: '2026-10-05' }, { phase: 'AP', started_at: '2026-11-20', ended_at: '2026-11-22', kind: 'pause' }], '2026-11-30', ['EP', 'AP']);
  assert.deepEqual(s.rows.map((r) => [r.phase, r.client?.days ?? 0, r.clientPause?.days ?? 0, r.pause?.days ?? 0, r.days]), [['EP', 4, 10, 0, 14], ['AP', 0, 0, 2, 2]]);
  assert.deepEqual([s.clientDays, s.clientPauseDays, s.pauseDays, s.days], [4, 10, 2, 16]);
});

test('tarefa "Aguardando cliente": abre e fecha o período na etapa da tarefa', () => {
  const t1 = { id: 't1', phase: 'EP - Estudo Preliminar' };
  let waits = w.taskWaitTransition([], t1, 'waiting', '2026-11-01');
  assert.deepEqual(waits, [{ phase: 'EP - Estudo Preliminar', started_at: '2026-11-01', ended_at: null, task_id: 't1' }]);
  assert.equal(w.taskWaitTransition(waits, t1, 'waiting', '2026-11-02'), null, 'já aguardando');
  // Outra tarefa da mesma etapa ao mesmo tempo: os dias da etapa não contam em dobro
  waits = w.taskWaitTransition(waits, { id: 't2', phase: 'EP - Estudo Preliminar' }, 'waiting', '2026-11-05');
  assert.equal(w.openWaits(waits).length, 2);
  waits = w.taskWaitTransition(waits, t1, 'doing', '2026-11-11');
  assert.equal(w.waitsByPhase(waits, '2026-11-20')['EP - Estudo Preliminar'].days, 19, '01/11 a 20/11 (t2 ainda aberta)');
  waits = w.taskWaitTransition(waits, { id: 't2', phase: 'EP - Estudo Preliminar' }, 'done', '2026-11-15');
  const ep = w.waitsByPhase(waits, '2026-11-30')['EP - Estudo Preliminar'];
  assert.deepEqual([ep.days, ep.times, ep.open], [14, 1, false], 'um período só: 01/11 a 15/11');
  assert.equal(w.taskWaitTransition(waits, { id: 't3', phase: null }, 'waiting', '2026-12-01').at(-1).phase, 'Geral');
  // Separados no tempo: dois períodos
  const two = [...waits, { phase: 'EP - Estudo Preliminar', started_at: '2026-11-20', ended_at: '2026-11-25', task_id: 't4' }];
  assert.deepEqual([w.waitsByPhase(two, '2026-11-30')['EP - Estudo Preliminar'].days, w.waitsByPhase(two, '2026-11-30')['EP - Estudo Preliminar'].times], [19, 2]);
  assert.equal(w.totalWaitDays(two, '2026-11-30'), 19);
});

test('período antigo marcado pela lista fecha; os das tarefas ficam', () => {
  const waits = [
    { phase: 'AP', started_at: '2026-11-01', ended_at: null },
    { phase: 'EP', started_at: '2026-11-03', ended_at: null, task_id: 't1' },
    { phase: 'AP', started_at: '2026-11-04', ended_at: null, kind: 'pause' },
  ];
  const out = w.endListWaits(waits, '2026-11-10');
  assert.deepEqual(out.map((x) => x.ended_at), ['2026-11-10', null, null]);
});

test('tarefa "Aguardando prefeitura": conta à parte do cliente; trocar de um para o outro fecha e abre', () => {
  const t = { id: 't1', phase: 'PL - Projeto Legal' };
  let waits = w.taskWaitTransition([], t, 'city', '2026-11-01');
  assert.deepEqual(waits, [{ phase: 'PL - Projeto Legal', started_at: '2026-11-01', ended_at: null, task_id: 't1', kind: 'city' }]);
  assert.equal(w.taskWaitTransition(waits, t, 'city', '2026-11-02'), null, 'já na prefeitura');
  assert.equal(w.openWaits(waits).length, 0, 'não é tempo do cliente');
  assert.equal(w.openWaits(waits, 'city').length, 1);
  // Prefeitura pediu ajuste e o cliente precisa decidir: troca direto
  waits = w.taskWaitTransition(waits, t, 'waiting', '2026-11-21');
  assert.deepEqual(waits.map((x) => [x.kind ?? 'client', x.ended_at]), [['city', '2026-11-21'], ['client', null]]);
  waits = w.taskWaitTransition(waits, t, 'doing', '2026-11-26');
  const s = w.stopSummary(waits, '2026-11-30', ['PL - Projeto Legal']);
  assert.deepEqual([s.rows[0].city.days, s.rows[0].client.days, s.cityDays, s.clientDays, s.days], [20, 5, 20, 5, 25]);
});
