// Relatório anual do escritório: entradas e saídas do ano por mês em gráficos, o que sobrou para o
// caixa, categorias e tabela mês a mês; aberto pelo Financeiro e pelo relatório do mês.
import { BASE, eq, ls, ok, openApp, setupAdmin, spec } from './lib.mjs';

export default async function ({ browser }) {
  const s = spec('relatorio-anual');
  const { ctx, page } = await openApp(browser);
  const year = new Date().getFullYear();
  const money = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\u00a0/g, ' ');

  await s.step(
    'Financeiro → "Relatório anual" abre o ano atual com os dois gráficos',
    async () => {
      await setupAdmin(page);
      await page.goto(BASE + '/financeiro');
      await page.getByRole('button', { name: 'Relatório anual' }).click();
      await page.waitForURL(new RegExp(`/financeiro/relatorio-anual\\?ano=${year}`));
      await page.getByRole('heading', { name: 'Relatório anual' }).waitFor();
      eq(await page.locator('[data-report-year]').innerText(), String(year), 'ano');
      await page.locator('svg[data-annual-flow]').waitFor();
      await page.locator('svg[data-annual-result]').waitFor();
      eq(await page.locator('[data-annual-table] [data-annual-row]').count(), 12, 'meses na tabela');
    },
    page,
  );

  await s.step(
    'totais do ano batem com os lançamentos pagos no ano (sem transferências)',
    async () => {
      const entries = (await ls(page, 'finance_entries')).filter((e) => e.paid_at?.startsWith(String(year)) && e.kind !== 'transferencia');
      const total = (k) => Math.round(entries.filter((e) => e.kind === k).reduce((a, e) => a + e.amount * 100, 0)) / 100;
      const inc = total('receita');
      const out = total('despesa');
      ok(inc > 0 && out > 0, 'demo com entradas e saídas no ano');
      const summary = page.locator('[data-annual-summary]');
      await summary.getByText(money(inc), { exact: true }).waitFor();
      await summary.getByText(money(out), { exact: true }).waitFor();
      const foot = page.locator('[data-annual-table] tfoot');
      await foot.getByText(money(inc), { exact: true }).waitFor();
      // Mês a mês: a soma das entradas da tabela = total
      const now = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 7);
      const mIn = Math.round(entries.filter((e) => e.kind === 'receita' && e.paid_at.startsWith(now)).reduce((a, e) => a + e.amount * 100, 0)) / 100;
      await page.locator(`[data-annual-row="${now}"]`).getByText(money(mIn), { exact: true }).first().waitFor();
      // Gráfico com uma barra de entradas por mês que teve recebimento
      const months = new Set(entries.filter((e) => e.kind === 'receita').map((e) => e.paid_at.slice(0, 7)));
      eq(await page.locator('svg[data-annual-flow] rect.fill-success-solid:not([fill-opacity])').count(), months.size, 'barras de entradas');
    },
    page,
  );

  await s.step(
    'trocar de ano e voltar; o relatório do mês leva ao anual',
    async () => {
      await page.getByRole('button', { name: 'Ano anterior' }).click();
      await page.waitForURL(new RegExp(`ano=${year - 1}`));
      eq(await page.locator('[data-report-year]').innerText(), String(year - 1), 'ano anterior');
      await page.getByRole('button', { name: 'Próximo ano' }).click();
      await page.waitForURL(new RegExp(`ano=${year}`));
      await page.getByRole('link', { name: 'Relatório do mês' }).click();
      await page.waitForURL(/\/financeiro\/relatorio$|\/financeiro\/relatorio\?/);
      await page.getByRole('link', { name: 'Relatório anual' }).click();
      await page.waitForURL(new RegExp(`relatorio-anual\\?ano=${year}`));
      await page.locator('svg[data-annual-flow]').waitFor();
    },
    page,
  );

  await s.step(
    'no celular não rola a página para o lado',
    async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${BASE}/financeiro/relatorio-anual?ano=${year}`);
      await page.locator('svg[data-annual-flow]').waitFor();
      ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= 390, 'página mais larga que a tela');
      await page.setViewportSize({ width: 1440, height: 950 });
    },
    page,
  );

  await ctx.close();
  return s;
}
