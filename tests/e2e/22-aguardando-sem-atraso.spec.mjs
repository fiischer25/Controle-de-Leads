// Tarefa "Aguardando cliente" / "Aguardando prefeitura" conta como entregue pelo escritório: com o
// prazo vencido, não aparece como atrasada no projeto, nem como alerta na lista de projetos.
import { BASE, eq, ls, ok, openApp, patchTable, setupAdmin, spec } from './lib.mjs';

export default async function ({ browser }) {
  const s = spec('aguardando-sem-atraso');
  const { ctx, page } = await openApp(browser);
  const day = (n) => new Date(Date.now() + n * 864e5 - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);

  await s.step(
    'setup: uma tarefa em andamento vencida há 5 dias, as outras sem prazo',
    async () => {
      await setupAdmin(page);
      const tasks = await ls(page, 'tasks');
      const p = (await ls(page, 'projects')).find((x) => x.status === 'em_andamento' && tasks.some((t) => t.project_id === x.id && t.status !== 'done'));
      const t = tasks.filter((x) => x.project_id === p.id && x.status !== 'done').sort((a, b) => a.position - b.position)[0];
      await patchTable(
        page,
        'tasks',
        `rows.forEach((x) => { if (x.project_id !== arg.pid) return; if (x.id === arg.tid) Object.assign(x, { status: 'doing', due_date: arg.due }); else if (x.status !== 'done') x.due_date = null; });`,
        { pid: p.id, tid: t.id, due: day(-5) },
      );
      s.ctx = { pid: p.id, tid: t.id, title: t.title };
    },
    page,
  );

  await s.step(
    'em andamento: aparece como atrasada no projeto e com alerta na lista',
    async () => {
      const { pid } = s.ctx;
      await page.goto(`${BASE}/projetos/${pid}`);
      await page.getByText('1 atrasada', { exact: true }).waitFor();
      const end = page.locator('[data-task-row]').getByRole('button', { name: new RegExp(`^Fim de ${s.ctx.title}`) });
      ok(/text-danger-fg/.test((await end.getAttribute('class')) ?? ''), 'data de fim sem vermelho');
      await page.goto(BASE + '/projetos');
      await page.locator(`[data-project-row="${pid}"] [data-deadline-alert]`).waitFor();
    },
    page,
  );

  for (const [status, label] of [
    ['waiting', 'Aguardando cliente'],
    ['city', 'Aguardando prefeitura'],
  ]) {
    await s.step(
      `${label}: sem atraso no projeto e sem alerta na lista`,
      async () => {
        const { pid, tid, title } = s.ctx;
        // Muda pelo menu de status, como no dia a dia
        await page.goto(`${BASE}/projetos/${pid}`);
        await page.getByRole('button', { name: new RegExp(`^Status de ${title}: `) }).first().click();
        await page.getByRole('button', { name: label, exact: true }).click();
        await page.waitForFunction(([id, st]) => JSON.parse(localStorage.getItem('airos:v1:tasks')).find((t) => t.id === id).status === st, [tid, status]);
        await page.reload();
        await page.getByRole('region', { name: 'Etapas' }).waitFor();
        eq(await page.getByText('1 atrasada', { exact: true }).count(), 0, 'ainda atrasada no projeto');
        // Data de fim da tarefa sem o vermelho de vencida
        const end = page.locator('[data-task-row]').getByRole('button', { name: new RegExp(`^Fim de ${title}`) });
        ok(!/text-danger-fg/.test((await end.getAttribute('class')) ?? ''), 'data de fim em vermelho');
        await page.goto(BASE + '/projetos');
        await page.locator(`[data-project-row="${pid}"]`).waitFor();
        eq(await page.locator(`[data-project-row="${pid}"] [data-deadline-alert]`).count(), 0, 'alerta na lista');
        eq((await ls(page, 'tasks')).find((t) => t.id === tid).status, status, 'status salvo');
      },
      page,
    );
  }

  await ctx.close();
  return s;
}
