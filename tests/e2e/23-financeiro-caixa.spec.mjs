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
      await page.goto(BASE + '/financeiro');
      await page.getByRole('heading', { name: 'Entradas e saídas' }).waitFor();
      eq(await page.getByText(/banco de dados precisa/i).count(), 0, 'aviso do banco no topo');
    },
    page,
  );

  await s.step(
    'Ajustar saldo (forçado): Nubank fica em 40.000 sem criar lançamento nem mexer em entradas e saídas',
    async () => {
      // Uma conta Nubank (conta corrente) além do cartão Nubank do demo
      await patchTable(
        page,
        'finance_accounts',
        `rows.push({ id: 'acc-nubank', name: 'Nubank PJ', kind: 'banco', opening_balance: 75000, color: '#7c3aed', active: true, position: 99, created_at: new Date().toISOString() });`,
      );
      await page.goto(BASE + '/financeiro');
      const flow = async () => page.locator('[data-flow-month]').allInnerTexts();
      const office = async () => page.locator('[data-office-tile]').allInnerTexts();
      const flowBefore = await flow();
      const officeBefore = await office();
      const before = await ls(page, 'finance_entries');
      await page.goto(BASE + '/financeiro?aba=contas');
      await page.getByRole('button', { name: 'Ajustar saldo' }).click();
      const d = page.getByRole('dialog', { name: 'Ajustar saldo' });
      // Já vem no Nubank (a conta, não o cartão)
      ok((await d.getByLabel('Conta do ajuste').innerText()).includes('Nubank PJ'), 'conta padrão Nubank');
      await d.getByText('No sistema: R$ 75.000,00').waitFor();
      await d.getByLabel('Saldo real da conta').fill('4000000');
      await d.locator('[data-adjust-diff]').getByText('Nenhum lançamento é criado', { exact: false }).waitFor();
      await d.getByRole('button', { name: 'Ajustar saldo' }).click();
      await d.waitFor({ state: 'detached' });
      eq(JSON.stringify(await ls(page, 'finance_entries')), JSON.stringify(before), 'lançamentos sem mudança');
      eq((await ls(page, 'finance_accounts')).find((a) => a.id === 'acc-nubank').opening_balance, 40000, 'saldo inicial');
      await page.getByText('R$ 40.000,00', { exact: true }).first().waitFor();
      // Entradas e saídas e o caixa do escritório continuam iguais
      await page.goto(BASE + '/financeiro');
      eq(JSON.stringify(await flow()), JSON.stringify(flowBefore), 'entradas e saídas');
      eq(JSON.stringify(await office()), JSON.stringify(officeBefore), 'caixa do escritório');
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
