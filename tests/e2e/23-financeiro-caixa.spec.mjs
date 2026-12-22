// Financeiro: sem o aviso de atualização do banco no topo; "Ajustar saldo" deixa o saldo em contas
// no valor real (a diferença vira pró-labore pago); gráficos "Entradas e saídas" e "Caixa do escritório".
import { BASE, eq, ls, ok, openApp, patchTable, setupAdmin, spec } from './lib.mjs';

export default async function ({ browser }) {
  const s = spec('financeiro-caixa');
  const { ctx, page } = await openApp(browser);

  await s.step(
    'sem o aviso "O banco de dados precisa de atualização" no topo',
    async () => {
      await setupAdmin(page);
      // Saldo do sistema acima do real (retiradas que não foram lançadas): +60.000 na primeira conta
      await patchTable(page, 'finance_accounts', `const a = rows.find((x) => x.active); a.opening_balance = (a.opening_balance || 0) + 60000;`);
      await page.goto(BASE + '/financeiro');
      await page.getByRole('heading', { name: 'Entradas e saídas' }).waitFor();
      eq(await page.getByText(/banco de dados precisa/i).count(), 0, 'aviso do banco no topo');
    },
    page,
  );

  await s.step(
    'Ajustar saldo: informando 40.000 de total, o saldo em contas fica 40.000 e a diferença vira pró-labore do Matheus',
    async () => {
      const before = (await ls(page, 'finance_entries')).length;
      await page.goto(BASE + '/financeiro?aba=contas');
      await page.getByRole('button', { name: 'Ajustar saldo' }).click();
      const d = page.getByRole('dialog', { name: 'Ajustar saldo' });
      // Padrão: informa o total em contas (o "Saldo em contas" da Visão geral)
      eq(await d.getByRole('radio', { name: 'O total em contas' }).getAttribute('aria-checked'), 'true', 'modo total');
      await d.getByLabel('Saldo real em contas').fill('4000000');
      await d.locator('[data-adjust-diff="despesa"]').getByText('R$ 40.000,00').waitFor();
      // Já vem com quem está usando (Matheus); escolhe de novo pela lista
      await d.getByLabel('Pessoa do pró-labore').click();
      await page.getByRole('option', { name: 'Matheus Fischer', exact: true }).click();
      eq(await d.getByLabel('Descrição do ajuste').getAttribute('placeholder'), 'Pró-labore Matheus (ajuste de saldo)', 'descrição sugerida');
      await d.getByRole('button', { name: 'Lançar ajuste' }).click();
      await d.waitFor({ state: 'detached' });
      const entries = await ls(page, 'finance_entries');
      eq(entries.length, before + 1, 'um lançamento de ajuste');
      const adj = entries.find((e) => /^Ajuste de saldo/.test(e.notes ?? ''));
      ok(adj?.paid_at, 'ajuste pago');
      eq(adj.kind, 'despesa', 'tipo');
      const me = (await ls(page, 'profiles')).find((p) => p.name === 'Matheus Fischer');
      eq(adj.member_id, me.id, 'pró-labore do Matheus');
      eq(adj.description, 'Pró-labore Matheus (ajuste de saldo)', 'descrição');
      const cats = await ls(page, 'finance_categories');
      ok(/pró-labore|pro-labore|salári|folha/i.test(cats.find((c) => c.id === adj.category_id)?.name ?? ''), 'categoria de pró-labore');
      await page.goto(BASE + '/financeiro');
      const kpi = page.locator('[data-month-cards] .metric-tile').filter({ hasText: 'Saldo em contas' });
      await kpi.getByText('R$ 40.000', { exact: false }).first().waitFor();
    },
    page,
  );

  await s.step(
    'Caixa do escritório: 12 meses até o mês atual, com sobra do mês e acumulados',
    async () => {
      await page.goto(BASE + '/financeiro');
      const chart = page.locator('[data-office-cash]');
      await chart.scrollIntoViewIfNeeded();
      eq(await chart.locator('[data-office-month]').count(), 12, 'meses no gráfico');
      const now = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 7);
      eq(await chart.locator('[data-office-month]').last().getAttribute('data-office-month'), now, 'último mês = atual');
      eq(await chart.locator('[data-office-month][aria-pressed="true"]').getAttribute('data-office-month'), now, 'mês atual marcado');
      eq(await chart.locator('[data-office-tile]').count(), 3, 'três números');
      await chart.getByText(`Acumulado em ${now.slice(0, 4)}`).waitFor();
      await chart.getByText('Acumulado em 12 meses').waitFor();
      // Clicar num mês troca o mês escolhido da página
      const first = await chart.locator('[data-office-month]').nth(9).getAttribute('data-office-month');
      await chart.locator('[data-office-month]').nth(9).click();
      await page.waitForURL(new RegExp(`mes=${first}`));
      eq(await page.locator('[data-office-cash] [data-office-month]').last().getAttribute('data-office-month'), first, 'gráfico termina no mês escolhido');
    },
    page,
  );

  await ctx.close();
  return s;
}
