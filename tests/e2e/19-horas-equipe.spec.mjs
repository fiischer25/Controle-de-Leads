// Equipe → clicar na pessoa: horas do mês (trocar de mês), por projeto e por tarefa, e a
// comparação de tarefas iguais em projetos diferentes com a média da equipe.
import { BASE, DEMO_MEMBER, eq, ls, ok, openApp, patchTable, setupAdmin, spec } from './lib.mjs';

const TITLE = 'Levantamento cadastral E2E';
const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export default async function ({ browser }) {
  const s = spec('horas-equipe');
  const { ctx, page } = await openApp(browser);

  await s.step(
    'setup: a mesma tarefa em dois projetos, com horas de duas pessoas',
    async () => {
      await setupAdmin(page);
      const profiles = await ls(page, 'profiles');
      const ana = profiles.find((p) => p.email === DEMO_MEMBER.email);
      const other = profiles.find((p) => p.id !== ana.id);
      const [p1, p2, p3] = (await ls(page, 'projects')).filter((p) => p.status !== 'cancelado');
      const now = new Date();
      const iso = new Date().toISOString();
      const task = (id, project, o) => ({
        id, project_id: project.id, phase: 'Levantamento', title: TITLE, description: null, assignee_id: ana.id, status: 'done', priority: 'media',
        start_date: null, due_date: null, estimated_hours: 5, position: 999, checklist: [], attachments: [], completed_at: iso, created_by: null, created_at: iso, updated_at: iso, ...o,
      });
      await patchTable(page, 'tasks', 'return [...rows.filter((r) => !r.id.startsWith("e2e-")), ...arg];', [task('e2e-t1', p1), task('e2e-t2', p2), task('e2e-t3', p3, { assignee_id: other.id })]);
      const at = (d, h) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h).toISOString();
      const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 15);
      const entry = (id, task_id, user_id, started, minutes) => ({ id, task_id, user_id, started_at: started, ended_at: started, minutes, note: null, created_at: started });
      await patchTable(page, 'time_entries', 'return [...rows.filter((r) => !r.id.startsWith("e2e-")), ...arg];', [
        entry('e2e-1', 'e2e-t1', ana.id, at(now, 8), 240), // Ana: 4h no projeto 1 (este mês)
        entry('e2e-2', 'e2e-t2', ana.id, at(now, 13), 360), // Ana: 6h no projeto 2 (este mês)
        entry('e2e-3', 'e2e-t1', ana.id, at(lastMonth, 9), 60), // + 1h no mês passado
        entry('e2e-4', 'e2e-t3', other.id, at(now, 9), 120), // outra pessoa, a mesma tarefa no projeto 3: 2h
        entry('e2e-5', 'e2e-t2', other.id, at(now, 15), 30), // e ajudou a Ana no projeto 2 (dividida: não entra na média)
      ]);
      const entries = (await ls(page, 'time_entries')).filter((e) => e.user_id === ana.id && e.ended_at);
      const inMonth = (d) => entries.filter((e) => key(new Date(e.started_at)) === key(d)).reduce((a, e) => a + e.minutes, 0);
      s.ctx = { otherFirst: other.name.split(' ')[0], ana, p1, p2, month: inMonth(now), last: inMonth(lastMonth), lastKey: key(lastMonth) };
    },
    page,
  );

  await s.step(
    'clicar na pessoa abre as horas do mês, por projeto e por tarefa',
    async () => {
      const { ana, p1, p2, month } = s.ctx;
      await page.goto(BASE + '/equipe');
      await page.getByRole('button', { name: new RegExp(ana.name) }).first().click();
      await page.waitForURL(new RegExp(`membro=${ana.id}`));
      const box = page.locator(`[data-member-hours="${ana.id}"]`);
      await box.waitFor();
      const fmt = (m) => (m % 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}min` : `${m / 60}h`);
      eq(await box.locator('[data-member-month-total]').innerText(), fmt(month), 'horas no mês');
      const rows = box.locator(`[data-member-task="${TITLE}"]`);
      eq(await rows.count(), 2, 'a tarefa nos dois projetos');
      const texts = (await rows.allInnerTexts()).map((t) => t.replace(/\s+/g, ' '));
      ok(texts.some((t) => t.includes(p1.name) && t.includes('4h') && t.includes('5h')), `projeto 1: ${texts}`);
      ok(texts.some((t) => t.includes(p2.name) && t.includes('6h') && t.includes('equipe 6h 30min')), `projeto 2: ${texts}`);
      await box.getByText(p2.name, { exact: true }).first().waitFor();
      // Clicar na tarefa abre a tarefa
      await rows.first().click();
      await page.getByRole('dialog').getByText(TITLE).first().waitFor();
      await page.keyboard.press('Escape');
    },
    page,
  );

  await s.step(
    'tarefas iguais: média da pessoa, da equipe e a diferença',
    async () => {
      const { p1, p2 } = s.ctx;
      const g = page.locator(`[data-same-task="${TITLE}"]`);
      await g.waitFor();
      // Ana: 5h (1h no mês passado + 4h) e 6h → média 5h 30min; equipe: 2h → +175%
      eq(await g.locator('[data-my-avg]').innerText(), '5h 30min', 'média da pessoa');
      eq(await g.locator('[data-team-avg]').innerText(), '2h', 'média da equipe');
      eq(await g.locator('[data-diff]').getAttribute('data-diff'), 'slower', 'mais lenta que a equipe');
      ok((await g.locator('[data-diff]').innerText()).includes('+175%'), 'diferença');
      const chips = await g.innerText();
      ok(chips.includes(p1.name) && chips.includes(p2.name), 'os dois projetos');
      ok(chips.includes('de 5h a 6h'), 'menor e maior tempo');
      ok(chips.includes(`dividida com ${s.ctx.otherFirst}`), 'tarefa dividida');
    },
    page,
  );

  await s.step(
    'trocar de mês: mês anterior e de volta',
    async () => {
      const { ana, last, lastKey } = s.ctx;
      const box = page.locator(`[data-member-hours="${ana.id}"]`);
      await box.getByRole('button', { name: 'Mês anterior' }).click();
      await page.waitForURL(new RegExp(`mes=${lastKey}`));
      eq(await box.getAttribute('data-month'), lastKey, 'mês anterior');
      const fmt = (m) => (m % 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}min` : m ? `${m / 60}h` : '0min');
      eq(await box.locator('[data-member-month-total]').innerText(), fmt(last), 'horas do mês anterior');
      // Recarregar mantém a pessoa e o mês
      await page.reload();
      eq(await page.locator(`[data-member-hours="${ana.id}"]`).getAttribute('data-month'), lastKey, 'mês guardado no endereço');
      await page.locator(`[data-member-hours="${ana.id}"]`).getByRole('button', { name: 'Próximo mês' }).click();
      await page.waitForFunction(() => !location.search.includes('mes='));
      // Fechar: clicar de novo na pessoa
      await page.getByRole('button', { name: new RegExp(ana.name) }).first().click();
      await page.waitForFunction(() => !document.querySelector('[data-member-hours]'));
    },
    page,
  );

  await s.step(
    'celular: sem rolagem para o lado',
    async () => {
      const { ana } = s.ctx;
      const m = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR', hasTouch: true, isMobile: true, storageState: await ctx.storageState() });
      const mp = await m.newPage();
      await mp.goto(`${BASE}/equipe?membro=${ana.id}`);
      await mp.locator(`[data-same-task="${TITLE}"]`).waitFor();
      eq(await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0, 'rolagem horizontal');
      await m.close();
    },
    page,
  );

  await ctx.close();
  return s;
}
