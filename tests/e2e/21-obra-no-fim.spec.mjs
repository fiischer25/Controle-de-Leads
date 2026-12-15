// Lista de projetos: os projetos em Obra ficam sempre no fim, em qualquer ordem escolhida e
// também nos cartões; entre eles, vale a ordem escolhida.
import { BASE, eq, ls, ok, openApp, patchTable, setupAdmin, spec } from './lib.mjs';

export default async function ({ browser }) {
  const s = spec('obra-no-fim');
  const { ctx, page } = await openApp(browser);

  await s.step(
    'setup: os dois primeiros projetos por nome vão para Obra',
    async () => {
      await setupAdmin(page);
      const active = (await ls(page, 'projects')).filter((p) => !['concluido', 'cancelado'].includes(p.status));
      ok(active.length >= 3, 'projetos ativos');
      const byName = [...active].sort((a, b) => a.name.localeCompare(b.name));
      const obra = byName.slice(0, 2).map((p) => p.id);
      await patchTable(page, 'projects', 'rows.forEach((p) => { if (arg.includes(p.id)) Object.assign(p, { status: "obra", status_manual: true, macro_stage: "Obra" }); });', obra);
      s.ctx = { obra, names: byName.slice(0, 2).map((p) => p.name) };
    },
    page,
  );

  await s.step(
    'tabela: Obra no fim em todas as ordens',
    async () => {
      const { obra, names } = s.ctx;
      await page.goto(BASE + '/projetos');
      const check = async (what) => {
        const rows = page.locator('[data-project-row]');
        await rows.first().waitFor();
        const flags = await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-project-obra') === 'sim'));
        const firstObra = flags.indexOf(true);
        ok(firstObra > 0 && flags.slice(firstObra).every(Boolean), `${what}: obra fora do fim (${flags.join(',')})`);
        const ids = await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-project-row')));
        eq(ids.slice(-2).sort(), [...obra].sort(), `${what}: os dois de obra no fim`);
      };
      await check('mais urgentes');
      for (const label of ['Prazo de entrega', 'Nome', 'Mais adiantados', 'Mais recentes']) {
        await page.getByRole('combobox', { name: 'Ordenar' }).click();
        await page.getByRole('option', { name: label, exact: true }).click();
        await check(label);
      }
      // Por nome: entre os de obra, vale a ordem por nome
      await page.getByRole('combobox', { name: 'Ordenar' }).click();
      await page.getByRole('option', { name: 'Nome', exact: true }).click();
      const shown = await page.locator('[data-project-name]').allInnerTexts();
      eq(shown.slice(-2), names, 'obra em ordem de nome');
      const rest = shown.slice(0, -2);
      eq(rest, [...rest].sort((a, b) => a.localeCompare(b)), 'demais em ordem de nome');
    },
    page,
  );

  await s.step(
    'aba Todos: finalizados depois dos de Obra',
    async () => {
      const { obra } = s.ctx;
      await page.getByRole('combobox', { name: 'Ordenar' }).click();
      await page.getByRole('option', { name: 'Mais urgentes primeiro', exact: true }).click();
      await page.getByRole('tab', { name: /^Todos/ }).click();
      const done = (await ls(page, 'projects')).filter((p) => p.status === 'concluido').map((p) => p.id);
      ok(done.length >= 1, 'projeto finalizado na demonstração');
      const ids = await page.locator('[data-project-row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-project-row')));
      eq(ids.slice(-done.length).sort(), [...done].sort(), 'finalizados no fim');
      eq(ids.slice(-done.length - 2, -done.length).sort(), [...obra].sort(), 'obra logo antes');
      await page.getByRole('tab', { name: /^Ativos/ }).click();
    },
    page,
  );

  await s.step(
    'cartões: Obra no fim',
    async () => {
      const { obra } = s.ctx;
      await page.getByRole('button', { name: 'Ver em cartões' }).click();
      const hrefs = await page.locator('main li > a[href^="/projetos/"]').evaluateAll((els) => els.map((e) => e.getAttribute('href').split('/').pop()));
      ok(hrefs.length >= 3, 'cartões');
      eq(hrefs.slice(-2).sort(), [...obra].sort(), 'obra no fim dos cartões');
      await page.getByRole('button', { name: 'Ver em tabela' }).click().catch(() => undefined);
    },
    page,
  );

  await ctx.close();
  return s;
}
