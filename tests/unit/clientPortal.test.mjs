// Portal do cliente (src/lib/clientPortal.ts): etapas e andamento para o cliente, aguardando o
// retorno dele, pasta do OneDrive, parcelas pagas/vencidas/a vencer e o código do link.
// Rodar: npm run test:unit
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'airos-portal-'));
const out = join(dir, 'clientPortal.mjs');
await build({ entryPoints: [new URL('../../src/lib/clientPortal.ts', import.meta.url).pathname], bundle: true, format: 'esm', outfile: out, logLevel: 'silent' });
const { portalView, portalPhases, portalFinance, cleanUrl, isOneDriveUrl, newPortalToken, portalUrl } = await import(out);
rmSync(dir, { recursive: true, force: true });

const T = '2026-11-20';
const project = (o) => ({
  id: 'p1', code: 'PRJ-001', name: 'Casa Jardins', type: 'Residencial', status: 'em_andamento', macro_stage: null, client_waits: [],
  start_date: '2026-09-01', due_date: '2027-02-01', completed_at: null, site_city: 'Campinas', client_files_url: null, ...o,
});
const task = (o) => ({ project_id: 'p1', phase: 'LD', status: 'todo', position: 0, start_date: null, due_date: null, completed_at: null, ...o });
const tasks = [
  task({ phase: 'LD - Levantamento', status: 'done', position: 1, start_date: '2026-09-01', due_date: '2026-09-10', completed_at: '2026-09-09T15:00:00Z' }),
  task({ phase: 'LD - Levantamento', status: 'done', position: 2, start_date: '2026-09-05', due_date: '2026-09-12', completed_at: '2026-09-12T10:00:00Z' }),
  task({ phase: 'EP - Estudo preliminar', status: 'done', position: 3, due_date: '2026-10-10' }),
  task({ phase: 'EP - Estudo preliminar', status: 'doing', position: 4, start_date: '2026-10-01', due_date: '2026-11-30' }),
  task({ phase: 'AP - Anteprojeto', status: 'todo', position: 5, start_date: '2026-12-01', due_date: '2026-12-20' }),
];

test('etapas na ordem do cronograma: concluída, atual e próximas, com as datas', () => {
  const ph = portalPhases(tasks, 'em_andamento');
  assert.deepEqual(ph.map((x) => [x.name, x.state]), [['LD - Levantamento', 'done'], ['EP - Estudo preliminar', 'current'], ['AP - Anteprojeto', 'next']]);
  assert.equal(ph[0].finishedAt, '2026-09-12');
  assert.deepEqual([ph[1].start, ph[1].end], ['2026-10-01', '2026-11-30']);
  assert.deepEqual([ph[2].start, ph[2].end], ['2026-12-01', '2026-12-20']);
  // Projeto finalizado: tudo concluído
  assert.ok(portalPhases(tasks, 'concluido').every((x) => x.state === 'done'));
});

test('tela do cliente: andamento, etapa atual, pasta do OneDrive e projetos cancelados fora', () => {
  const v = portalView(
    {
      office: { office_name: 'AIROS Arquitetura', logo_url: null },
      client: { name: '  Joana Prado Lima ', finance: true },
      projects: [
        project({ client_files_url: '1drv.ms/f/s!abc' }),
        project({ id: 'p2', name: 'Escritório', status: 'concluido', start_date: '2025-01-01' }),
        project({ id: 'p3', name: 'Cancelado', status: 'cancelado' }),
      ],
      tasks,
      entries: [],
    },
    T,
  );
  assert.equal(v.firstName, 'Joana');
  assert.deepEqual(v.projects.map((p) => p.name), ['Casa Jardins', 'Escritório']);
  const p = v.projects[0];
  assert.equal(p.progress, 60);
  assert.equal(p.stage, 'EP - Estudo preliminar');
  assert.equal(p.statusLabel, 'Em andamento');
  assert.equal(p.filesUrl, 'https://1drv.ms/f/s!abc');
  assert.equal(p.waiting, null);
  assert.equal(v.projects[1].progress, 100);
  assert.equal(v.projects[1].stage, 'Projeto finalizado');
  assert.equal(v.finance, null, 'sem parcelas, sem quadro de pagamentos');
});

test('aguardando o retorno do cliente: etapa e há quantos dias; etapas escolhidas à mão', () => {
  const data = (o) => ({ office: null, client: { name: 'Joana', finance: false }, projects: [project(o)], tasks, entries: [{ id: 'e', description: 'x', amount: 1, due_date: T, paid_at: null }] });
  const w = portalView(data({ macro_stage: 'Aguardando retorno cliente', client_waits: [{ phase: 'EP - Estudo preliminar', started_at: '2026-11-10', ended_at: null }] }), T).projects[0];
  assert.deepEqual(w.waiting, { phase: 'EP - Estudo preliminar', days: 10 });
  assert.equal(w.stage, 'EP - Estudo preliminar', 'etapa em análise');
  // Retorno já dado: não aparece
  assert.equal(portalView(data({ client_waits: [{ phase: 'EP', started_at: '2026-11-01', ended_at: '2026-11-05' }] }), T).projects[0].waiting, null);
  assert.equal(portalView(data({ macro_stage: 'Reunião com cliente' }), T).projects[0].stage, 'Reunião com você');
  assert.equal(portalView(data({ status: 'obra' }), T).projects[0].statusLabel, 'Em obra');
  // Escritório escondeu as parcelas
  assert.equal(portalView(data({}), T).finance, null);
});

test('parcelas: pagas, vencidas e a vencer, totais e a próxima', () => {
  const f = portalFinance(
    [
      { id: 'c', description: 'Parcela 3/3', amount: 3000, due_date: '2026-12-10', paid_at: null, installment: 3, installments: 3, project_id: 'p1' },
      { id: 'a', description: 'Parcela 1/3', amount: 3000, due_date: '2026-10-10', paid_at: '2026-10-09', installment: 1, installments: 3, project_id: 'p1' },
      { id: 'b', description: 'Parcela 2/3', amount: '3000.5', due_date: '2026-11-10', paid_at: null, installment: 2, installments: 3, project_id: 'p1' },
    ],
    T,
  );
  assert.deepEqual(f.items.map((x) => [x.id, x.state]), [['a', 'pago'], ['b', 'vencida'], ['c', 'a_vencer']]);
  assert.deepEqual([f.total, f.paid, f.open, f.overdue], [9000.5, 3000, 6000.5, 3000.5]);
  assert.equal(f.next.id, 'b');
});

test('link: endereço, OneDrive e código secreto', () => {
  assert.equal(cleanUrl('  '), null);
  assert.equal(cleanUrl('http://x.com'), 'http://x.com');
  assert.ok(isOneDriveUrl('https://1drv.ms/f/s!Abc'));
  assert.ok(isOneDriveUrl('https://airos-my.sharepoint.com/:f:/g/personal/x'));
  assert.ok(isOneDriveUrl('https://onedrive.live.com/?id=1'));
  assert.ok(!isOneDriveUrl('https://drive.google.com/drive/folders/1'));
  assert.ok(!isOneDriveUrl('https://fake1drv.ms.example.com/'));
  const a = newPortalToken();
  const b = newPortalToken();
  assert.match(a, /^[A-Za-z2-9]{32}$/);
  assert.notEqual(a, b);
  assert.equal(portalUrl('abc', 'https://app.airos.com.br/'), 'https://app.airos.com.br/portal/abc');
});
