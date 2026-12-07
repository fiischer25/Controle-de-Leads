// Projeto → excluir uma etapa inteira (todas as tarefas dela de uma vez), com as horas e os
// comentários; a etapa escolhida na lista volta ao automático. Computador (tabela) e celular.
import { BASE, eq, ls, ok, openApp, patchTable, setupAdmin, spec } from './lib.mjs';

export default async function ({ browser }) {
  const s = spec('excluir-etapa');
  const { ctx, page } = await openApp(browser);
  const phaseOf = (t) => t.phase || 'Geral';

  await s.step(
    'setup: projeto com etapas, horas lançadas e a etapa escolhida na lista',
    async () => {
      await setupAdmin(page);
      const tasks = await ls(page, 'tasks');
      const projects = (await ls(page, 'projects')).filter((p) => p.status !== 'cancelado');
      const pick = projects.find((p) => new Set(tasks.filter((t) => t.project_id === p.id).map(phaseOf)).size >= 3);
      ok(pick, 'projeto com 3 etapas');
      const mine = tasks.filter((t) => t.project_id === pick.id);
      const phases = [...new Set(mine.sort((a, b) => a.position - b.position).map(phaseOf))];
      const target = phases.find((ph) => mine.filter((t) => phaseOf(t) === ph).length >= 2) ?? phases[0];
      const first = mine.find((t) => phaseOf(t) === target);
      const now = new Date().toISOString();
      await patchTable(page, 'time_entries', 'rows.push(arg);', { id: 'etapa-e2e-h', task_id: first.id, user_id: (await ls(page, 'profiles'))[0].id, started_at: now, ended_at: now, minutes: 95, note: null, created_at: now });
      await patchTable(page, 'task_comments', 'rows.push(arg);', { id: 'etapa-e2e-c', task_id: first.id, user_id: (await ls(page, 'profiles'))[0].id, body: 'Comentário de teste', created_at: now });
      await patchTable(page, 'projects', 'rows.forEach((p) => { if (p.id === arg.id) p.macro_stage = arg.phase; });', { id: pick.id, phase: target });
      const ids = new Set(mine.filter((t) => phaseOf(t) === target).map((t) => t.id));
      const minutes = Math.round((await ls(page, 'time_entries')).filter((e) => ids.has(e.task_id)).reduce((a, e) => a + e.minutes, 0));
      const hours = minutes % 60 ? `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}min` : `${minutes / 60}h`;
      s.ctx = { pid: pick.id, phases, target, count: ids.size, total: mine.length, hours };
    },
    page,
  );

  await s.step(
    'tabela: menu da etapa → Excluir etapa → tarefas, horas e comentários somem',
    async () => {
      const { pid, target, count, total, hours } = s.ctx;
      await page.goto(`${BASE}/projetos/${pid}`);
      await page.getByRole('button', { name: `Ações da etapa ${target}`, exact: true }).click();
      await page.getByRole('button', { name: 'Excluir etapa' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByText('Não dá para desfazer', { exact: false }).waitFor();
      const text = await dialog.innerText();
      ok(text.includes(target) && text.includes(`${count} tarefas`) && text.includes(`as ${hours} lançadas`), `mensagem: ${JSON.stringify(text)}`);
      // Cancelar não exclui nada
      await dialog.getByRole('button', { name: 'Cancelar' }).click();
      eq((await ls(page, 'tasks')).filter((t) => t.project_id === pid).length, total, 'cancelar excluiu');
      await page.getByRole('button', { name: `Ações da etapa ${target}`, exact: true }).click();
      await page.getByRole('button', { name: 'Excluir etapa' }).click();
      await page.getByRole('dialog').getByRole('button', { name: `Excluir etapa e ${count} tarefas` }).click();
      await page.getByText(`Etapa ${target} excluída.`).waitFor();
      const left = (await ls(page, 'tasks')).filter((t) => t.project_id === pid);
      eq(left.length, total - count, 'tarefas restantes');
      ok(!left.some((t) => phaseOf(t) === target), 'sobrou tarefa da etapa');
      ok(!(await ls(page, 'time_entries')).some((e) => e.id === 'etapa-e2e-h'), 'horas da etapa');
      ok(!(await ls(page, 'task_comments')).some((c) => c.id === 'etapa-e2e-c'), 'comentário da etapa');
      eq((await ls(page, 'projects')).find((p) => p.id === pid).macro_stage ?? null, null, 'etapa da lista volta ao automático');
      eq(await page.getByRole('button', { name: `Ações da etapa ${target}`, exact: true }).count(), 0, 'etapa ainda na tela');
      ok((await ls(page, 'activity_log')).some((a) => a.action === 'phase_deleted' && a.description.includes(target)), 'atividade registrada');
    },
    page,
  );

  await s.step(
    'celular: excluir outra etapa pela lista de etapas',
    async () => {
      const { pid, phases, target } = s.ctx;
      const other = phases.find((ph) => ph !== target);
      const m = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR', hasTouch: true, isMobile: true, storageState: await ctx.storageState() });
      const mp = await m.newPage();
      await mp.goto(`${BASE}/projetos/${pid}`);
      await mp.getByRole('button', { name: `Ações da etapa ${other}`, exact: true }).click();
      await mp.getByRole('button', { name: 'Excluir etapa' }).click();
      await mp.getByRole('dialog').getByRole('button', { name: /^Excluir etapa e / }).click();
      await mp.getByText(`Etapa ${other} excluída.`).waitFor();
      ok(!(await ls(mp, 'tasks')).some((t) => t.project_id === pid && phaseOf(t) === other), 'sobrou tarefa da etapa no celular');
      await m.close();
    },
    page,
  );

  await ctx.close();
  return s;
}
