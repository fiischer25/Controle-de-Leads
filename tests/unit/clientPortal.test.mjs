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
const { portalView, portalPhases, portalFinance, portalSchedule, documentKind, cleanUrl, isOneDriveUrl, newPortalToken, portalUrl } = await import(out);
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

test('cronograma: barras de início e fim no período, meses e hoje', () => {
  const ph = portalPhases(tasks, 'em_andamento');
  const s = portalSchedule(ph, T, '2026-09-01', '2027-01-10');
  assert.equal(s.start, '2026-09-01');
  assert.equal(s.end, '2027-01-10');
  const total = 132; // 01/09/2026 a 10/01/2027, dias corridos
  const [ld, ep, ap] = s.rows;
  assert.deepEqual([ld.start, ld.end, ld.days, ld.left], ['2026-09-01', '2026-09-12', 12, 0]);
  assert.equal(ld.width, Math.round((12 / total) * 10000) / 100);
  assert.deepEqual([ep.start, ep.end, ep.days], ['2026-10-01', '2026-11-30', 61]);
  assert.equal(ep.left, Math.round((30 / total) * 10000) / 100);
  assert.equal(ap.state, 'next');
  assert.deepEqual(s.months.map((m) => m.label), ['set 26', 'out', 'nov', 'dez', 'jan 27']);
  assert.ok(s.today > 50 && s.today < 70, `hoje: ${s.today}`);
  // Hoje fora do período e etapa sem datas
  assert.equal(portalSchedule(ph, '2027-03-01').today, null);
  const nodate = portalSchedule([...ph, { name: 'Obra', state: 'next', start: null, end: null, finishedAt: null, days: null }], T);
  assert.deepEqual([nodate.rows.at(-1).left, nodate.rows.at(-1).days], [null, null]);
  assert.equal(portalSchedule([{ name: 'X', state: 'next', start: null, end: null, finishedAt: null, days: null }], T), null);
});

test('atas: só as que o banco mandou, mais recentes primeiro, link com https', () => {
  const v = portalView(
    {
      office: null,
      client: { name: 'Joana', finance: false },
      projects: [
        project({
          minutes: [
            { id: 'a', date: '2026-10-01', title: 'Briefing', participants: null, topics: 'x', decisions: null, next_steps: null, file_url: null },
            { id: 'b', date: '2026-11-05', title: 'Estudo', participants: 'Joana', topics: null, decisions: 'Aprovado', next_steps: null, file_url: '1drv.ms/b/ata' },
          ],
        }),
      ],
      tasks,
      entries: [],
    },
    T,
  );
  const p = v.projects[0];
  assert.deepEqual(p.minutes.map((m) => m.title), ['Estudo', 'Briefing']);
  assert.equal(p.minutes[0].file_url, 'https://1drv.ms/b/ata');
  assert.equal(p.daysLeft, 73, '20/11 a 01/02');
  assert.ok(p.schedule, 'cronograma');
  // Banco sem a migração das atas: lista vazia
  assert.deepEqual(portalView({ office: null, client: { name: 'J', finance: false }, projects: [project({})], tasks: [], entries: [] }, T).projects[0].minutes, []);
});

test('documentos do projeto: mais recentes primeiro e o tipo de cada arquivo', () => {
  const v = portalView(
    {
      office: null,
      client: { name: 'Joana', finance: false },
      projects: [
        project({
          documents: [
            { id: '1', name: 'Contrato.pdf', path: 'projetos/p1/a-contrato.pdf', size: 1000, type: 'application/pdf', uploaded_at: '2026-09-01T10:00:00Z' },
            { id: '2', name: 'Planta.dwg', path: 'projetos/p1/b-planta.dwg', size: 5000, type: '', uploaded_at: '2026-11-01T10:00:00Z' },
            { id: '3', name: 'Sem caminho.pdf', path: '', size: 1, type: 'application/pdf', uploaded_at: '2026-12-01T10:00:00Z' },
          ],
        }),
      ],
      tasks,
      entries: [],
    },
    T,
  );
  assert.deepEqual(v.projects[0].documents.map((d) => d.name), ['Planta.dwg', 'Contrato.pdf']);
  assert.deepEqual(
    ['a.pdf', 'foto.JPG', 'orc.xlsx', 'memorial.docx', 'planta.dwg', 'x.zip', 'semext'].map((name) => documentKind({ name, type: '' })),
    ['PDF', 'Imagem', 'Planilha', 'Documento', 'DWG', 'ZIP', 'Arquivo'],
  );
  assert.equal(documentKind({ name: 'scan', type: 'image/png' }), 'Imagem');
  // Banco sem a migração dos documentos: lista vazia
  assert.deepEqual(portalView({ office: null, client: { name: 'J', finance: false }, projects: [project({})], tasks: [], entries: [] }, T).projects[0].documents, []);
});

test('tempo com o cliente por etapa no portal (sem as pausas)', () => {
  const v = portalView(
    {
      office: null,
      client: { name: 'Joana', finance: false },
      projects: [
        project({
          client_waits: [
            { phase: 'EP - Estudo preliminar', started_at: '2026-10-01', ended_at: '2026-10-31' },
            { phase: 'LD - Levantamento', started_at: '2026-09-02', ended_at: '2026-09-05' },
            { phase: 'AP - Anteprojeto', started_at: '2026-11-01', ended_at: '2026-11-10', kind: 'pause' },
          ],
        }),
      ],
      tasks,
      entries: [],
    },
    T,
  );
  const a = v.projects[0].analysis;
  assert.deepEqual(a.rows.map((r) => [r.phase, r.days, r.open]), [['LD - Levantamento', 3, false], ['EP - Estudo preliminar', 30, false]], 'na ordem das etapas, sem a pausa interna');
  assert.equal(a.total, 33);
  assert.equal(v.projects[0].waiting, null, 'pausa não é aguardando o cliente');
});

test('pausa a pedido do cliente aparece no portal; a interna não', () => {
  const v = portalView(
    {
      office: null,
      client: { name: 'Joana', finance: false },
      projects: [
        project({
          status: 'pausado',
          client_waits: [
            { phase: 'EP - Estudo preliminar', started_at: '2026-10-01', ended_at: '2026-10-11' },
            { phase: 'AP - Anteprojeto', started_at: '2026-10-20', ended_at: '2026-10-25', kind: 'pause' },
            { phase: 'AP - Anteprojeto', started_at: '2026-11-10', ended_at: null, kind: 'client_pause' },
          ],
        }),
      ],
      tasks,
      entries: [],
    },
    T,
  );
  const p = v.projects[0];
  assert.deepEqual(p.analysis.rows.map((r) => [r.phase, r.days, r.pauseDays, r.pauseOpen]), [['EP - Estudo preliminar', 10, 0, false], ['AP - Anteprojeto', 0, 10, true]]);
  assert.deepEqual([p.analysis.analysisDays, p.analysis.pauseDays, p.analysis.total], [10, 10, 20]);
  assert.deepEqual(p.clientPause, { phase: 'AP - Anteprojeto', days: 10 });
  assert.equal(p.stage, 'Pausado a seu pedido');
  // Pausa interna: o cliente vê só "Em pausa", sem o tempo
  const internal = portalView({ office: null, client: { name: 'J', finance: false }, projects: [project({ status: 'pausado', client_waits: [{ phase: 'EP', started_at: '2026-11-01', ended_at: null, kind: 'pause' }] })], tasks, entries: [] }, T).projects[0];
  assert.deepEqual([internal.stage, internal.clientPause, internal.analysis.total], ['Em pausa', null, 0]);
});

test('tempo na prefeitura por etapa no portal, separado do tempo com o cliente', () => {
  const v = portalView(
    {
      office: null,
      client: { name: 'Joana', finance: false },
      projects: [
        project({
          client_waits: [
            { phase: 'AP - Anteprojeto', started_at: '2026-10-01', ended_at: '2026-10-31', task_id: 'a', kind: 'city' },
            { phase: 'AP - Anteprojeto', started_at: '2026-11-10', ended_at: null, task_id: 'b', kind: 'city' },
            { phase: 'EP - Estudo preliminar', started_at: '2026-09-01', ended_at: '2026-09-05', task_id: 'c' },
          ],
        }),
      ],
      tasks,
      entries: [],
    },
    T,
  );
  const p = v.projects[0];
  assert.deepEqual(p.cityWait.rows.map((r) => [r.phase, r.days, r.times, r.open]), [['AP - Anteprojeto', 40, 2, true]]);
  assert.equal(p.cityWait.total, 40);
  assert.equal(p.analysis.total, 4, 'cliente à parte');
});
