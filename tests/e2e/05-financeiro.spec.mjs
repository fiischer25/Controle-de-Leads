// Financeiro: visão geral, lançamento mensal (12x), baixa, filtros, contas, rentabilidade,
// categorias, plano de honorários do projeto, importação de extrato OFX (sem duplicar),
// anexos, relatório em PDF e celular.
import { BASE, FIXTURES, eq, ls, ok, openApp, setupAdmin, spec } from './lib.mjs';

export default async function ({ browser }) {
  const s = spec('financeiro');
  const { ctx, page } = await openApp(browser);

  await s.step('setup', () => setupAdmin(page), page);

  await s.step(
    'visão geral com indicadores, fluxo e vencimentos',
    async () => {
      await page.locator('nav[aria-label="Navegação principal"]').getByTitle('Financeiro').click();
      await page.getByRole('heading', { level: 1, name: 'Financeiro' }).waitFor();
      await page.getByText('Saldo em contas', { exact: true }).first().waitFor();
      await page.getByRole('heading', { name: 'Entradas e saídas' }).waitFor();
      await page.getByRole('heading', { name: 'Caixa do escritório' }).waitFor();
      await page.getByRole('heading', { name: 'Vencidos e próximos 30 dias' }).waitFor();
    },
    page,
  );

  await s.step(
    'mesmo mês: as entradas do mês pagam as contas do mesmo mês (visão geral)',
    async () => {
      // Um navegador que ainda guarda a regra antiga ("mês seguinte") não muda nada
      await page.evaluate(() => localStorage.setItem('airos:caixa-modo', 'seguinte'));
      await page.reload();
      const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
      const now = new Date();
      const cur = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const curName = MONTHS[now.getMonth()];
      const brl = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(v).replace(/\s/g, ' ');
      const entries = await ls(page, 'finance_entries');
      const planned = (kind) => Math.round(entries.filter((e) => e.kind === kind && e.due_date.startsWith(cur)).reduce((a, e) => a + e.amount, 0) * 100) / 100;
      const card = (label) => page.locator('[data-month-cards] .metric-tile').filter({ has: page.getByText(label, { exact: true }) }).first();
      const text = async (label) => (await card(label).innerText()).replace(/\s/g, ' ');
      ok((await text(`Entradas de ${curName}`)).includes(brl(planned('receita'))), `entradas de ${curName}: ${brl(planned('receita'))}`);
      ok((await text(`Contas de ${curName}`)).includes(brl(planned('despesa'))), `contas de ${curName}: ${brl(planned('despesa'))}`);
      const leftover = planned('receita') - planned('despesa');
      ok((await text(`Sobra de ${curName}`)).includes(brl(Math.abs(leftover))), `sobra: ${brl(leftover)} em ${await text(`Sobra de ${curName}`)}`);
      ok((await text(`Sobra de ${curName}`)).includes(`entradas − contas de ${curName}`), 'explicação da sobra');
      await page.getByText(/as entradas pagam as contas do mesmo mês/).waitFor();
      ok(!(await page.getByText(/Recebido em |mês anterior/).count()), 'ainda mostra a regra do mês seguinte');
      ok(!(await page.getByRole('button', { name: /Entradas pagam o mês seguinte|Mesmo mês/ }).count()), 'seletor de regra ainda aparece');
    },
    page,
  );

  await s.step(
    'visão geral de outros meses: anterior, meses antigos pelo calendário e clique no gráfico',
    async () => {
      await page.goto(BASE + '/financeiro');
      const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
      const now = new Date();
      const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const cur = key(now);
      const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const prev = key(prevDate);
      const prevName = MONTHS[prevDate.getMonth()];
      const brl = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(v).replace(/\s/g, ' ');
      const entries = await ls(page, 'finance_entries');
      const sumOf = (list) => Math.round(list.reduce((a, e) => a + e.amount, 0) * 100) / 100;
      const card = (label) => page.locator('[data-month-cards] .metric-tile').filter({ has: page.getByText(label, { exact: true }) }).first();
      const text = async (label) => (await card(label).innerText()).replace(/\s/g, ' ');
      // Mês anterior
      await page.getByRole('button', { name: 'Mês anterior' }).click();
      await page.waitForURL(new RegExp(`mes=${prev}`));
      const planned = sumOf(entries.filter((e) => e.kind === 'receita' && e.due_date.startsWith(prev)));
      ok((await text(`Entradas de ${prevName}`)).includes(brl(planned)), `entradas de ${prevName}: ${brl(planned)}`);
      await card(`Saldo no fim de ${prevName}`).waitFor();
      // Mês passado: a sobra é o recebido − pago no mês
      const realized = sumOf(entries.filter((e) => e.kind === 'receita' && e.paid_at?.startsWith(prev))) - sumOf(entries.filter((e) => e.kind === 'despesa' && e.paid_at?.startsWith(prev)));
      ok((await text(`Sobra de ${prevName}`)).includes(brl(Math.abs(realized))), `sobra de ${prevName}: ${brl(realized)} em ${await text(`Sobra de ${prevName}`)}`);
      await page.locator('[data-month-note]').getByText(/já passou/).waitFor();
      eq(await page.locator(`[data-flow-month="${prev}"]`).getAttribute('aria-pressed'), 'true', 'mês escolhido destacado no gráfico');
      // Mês antigo pelo calendário: janeiro do ano passado
      const year = now.getFullYear() - 1;
      await page.getByRole('button', { name: /^Escolher o mês/ }).click();
      const picker = page.getByRole('dialog', { name: 'Escolher o mês' });
      await picker.getByRole('button', { name: 'Ano anterior' }).click();
      eq(await picker.locator('[data-picker-year]').innerText(), String(year), 'ano no calendário');
      await picker.getByRole('button', { name: `Janeiro de ${year}`, exact: true }).click();
      await page.waitForURL(new RegExp(`mes=${year}-01`));
      await card('Entradas de janeiro').waitFor();
      eq(await page.locator('[data-month-picker]').getAttribute('data-month-picker'), `${year}-01`, 'mês no seletor');
      // Clique no mês do gráfico
      const someFlow = await page.locator('[data-flow-month]').nth(7).getAttribute('data-flow-month');
      await page.locator(`[data-flow-month="${someFlow}"]`).click();
      eq(await page.locator('[data-month-picker]').getAttribute('data-month-picker'), someFlow, 'mês pelo gráfico');
      // O mesmo mês nos lançamentos e no relatório
      await page.getByRole('button', { name: 'Mês anterior' }).click();
      const chosen = await page.locator('[data-month-picker]').getAttribute('data-month-picker');
      await page.getByRole('tab', { name: 'Lançamentos' }).click();
      eq(await page.locator('[data-month-picker]').getAttribute('data-month-picker'), chosen, 'mês nos lançamentos');
      await page.getByRole('button', { name: 'Relatório', exact: true }).click();
      await page.waitForURL(new RegExp(`/financeiro/relatorio\\?mes=${chosen}`));
      await page.goto(BASE + '/financeiro');
      eq(await page.locator('[data-month-picker]').getAttribute('data-month-picker'), cur, 'sem ?mes volta ao mês atual');
    },
    page,
  );

  await s.step(
    'categorias do escritório cadastradas sozinhas: projeto, acompanhamento, consultoria',
    async () => {
      // Banco só com as categorias iniciais (sem Consultoria) e navegador que ainda não aplicou as sugeridas
      const INITIAL = ['Honorários de projeto', 'Reserva técnica (RT)', 'Acompanhamento de obra', 'Outras receitas', 'Salários e pró-labore', 'Aluguel e condomínio', 'Impostos', 'Contabilidade'];
      await page.evaluate((keep) => {
        const rows = JSON.parse(localStorage.getItem('airos:v1:finance_categories'));
        localStorage.setItem('airos:v1:finance_categories', JSON.stringify(rows.filter((c) => keep.includes(c.name))));
        localStorage.removeItem('airos:finance-presets');
      }, INITIAL);
      await page.goto(BASE + '/financeiro');
      await page.getByRole('heading', { level: 1, name: 'Financeiro' }).waitFor();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('airos:v1:finance_categories')).some((c) => c.name === 'Consultoria e laudos'));
      await page.getByRole('button', { name: 'Receita', exact: true }).click();
      const d = page.getByRole('dialog');
      await d.getByRole('combobox', { name: 'Categoria' }).click();
      const options = await page.getByRole('option').allInnerTexts();
      const names = options.map((o) => o.trim()).filter((o) => o && !/^Sem categoria/.test(o));
      for (const n of ['Honorários de projeto', 'Acompanhamento de obra', 'Consultoria e laudos']) ok(names.includes(n), `faltou ${n}: ${names.join(', ')}`);
      eq(names.slice(0, 3), ['Honorários de projeto', 'Acompanhamento de obra', 'Consultoria e laudos'], 'mais usadas primeiro');
      eq(names[names.length - 1], 'Outras receitas', '"Outras" no fim');
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await d.waitFor({ state: 'detached' });
      const cats = await ls(page, 'finance_categories');
      eq(cats.filter((c) => c.name === 'Honorários de projeto').length, 1, 'sem repetir as que existiam');
      ok(cats.some((c) => c.name === 'Seguros' && c.kind === 'despesa'), 'despesas sugeridas também');
    },
    page,
  );

  await s.step(
    'categorias sugeridas para o escritório: adiciona as que faltam',
    async () => {
      await page.evaluate(() => {
        const rows = JSON.parse(localStorage.getItem('airos:v1:finance_categories'));
        localStorage.setItem('airos:v1:finance_categories', JSON.stringify(rows.filter((c) => !['Seguros', 'Consultoria e laudos'].includes(c.name))));
      });
      await page.goto(BASE + '/financeiro?aba=categorias');
      const box = page.getByRole('region', { name: 'Categorias sugeridas' });
      await box.getByText('Seguros').waitFor();
      await box.getByRole('button', { name: 'Adicionar as 2 categorias' }).click();
      await box.waitFor({ state: 'detached' });
      const cats = await ls(page, 'finance_categories');
      ok(cats.some((c) => c.name === 'Seguros' && c.kind === 'despesa') && cats.some((c) => c.name === 'Consultoria e laudos' && c.kind === 'receita'), 'categorias não adicionadas');
      await page.goto(BASE + '/financeiro');
    },
    page,
  );

  await s.step(
    'despesa mensal gera 12 lançamentos da mesma série',
    async () => {
      await page.getByRole('button', { name: 'Despesa', exact: true }).click();
      const d = page.getByRole('dialog');
      await d.getByPlaceholder(/Aluguel da sala/).fill('Assinatura Autodesk');
      await d.getByLabel('Valor').fill('45990');
      await d.getByRole('radio', { name: 'Todo mês' }).click();
      await d.getByLabel('Número de meses').fill('12');
      await d.getByRole('button', { name: 'Lançar' }).click();
      await d.waitFor({ state: 'detached' });
      const mine = (await ls(page, 'finance_entries')).filter((e) => e.description === 'Assinatura Autodesk');
      eq([mine.length, mine[0]?.amount, new Set(mine.map((e) => e.series_id)).size], [12, 459.9, 1], 'série');
    },
    page,
  );

  await s.step(
    'lançamentos: as entradas de cada mês pagam as contas do mesmo mês',
    async () => {
      await page.goto(BASE + '/financeiro?aba=lancamentos');
      const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
      const now = new Date();
      const cur = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const curName = MONTHS[now.getMonth()];
      const entries = await ls(page, 'finance_entries');
      const when = (e) => (e.paid_at ?? e.due_date).slice(0, 7);
      const total = (kind) => Math.round(entries.filter((e) => e.kind === kind && when(e) === cur).reduce((a, e) => a + e.amount, 0) * 100) / 100;
      const brl = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v).replace(/\s/g, ' ');
      const card = (label) => page.locator('[data-cash-cycle] .metric-tile').filter({ has: page.getByText(label, { exact: true }) });
      const text = async (label) => (await card(label).innerText()).replace(/\s/g, ' ');
      ok((await text(`Entradas de ${curName}`)).includes(brl(total('receita'))), `entradas de ${curName}: ${brl(total('receita'))}`);
      ok((await text(`Contas de ${curName}`)).includes(brl(total('despesa'))), `contas de ${curName}: ${brl(total('despesa'))}`);
      const leftover = Math.round((total('receita') - total('despesa')) * 100) / 100;
      ok((await text(`Sobra de ${curName}`)).includes(brl(Math.abs(leftover))), `sobra: ${brl(leftover)}`);
      await page.locator('[data-cycle-section="entradas"]').getByText(`pagam as contas de ${curName}`).waitFor();
      await page.locator('[data-cycle-section="contas"]').getByText(`pagas com as entradas de ${curName}`).waitFor();
      // Entradas primeiro, depois as contas que elas pagam
      const order = await page.locator('[data-cycle-section]').evaluateAll((els) => els.map((e) => e.getAttribute('data-cycle-section')));
      eq(order, ['entradas', 'contas'], 'ordem das seções');
      // Outro mês: a mesma regra (entradas e contas do próprio mês)
      await page.getByRole('button', { name: 'Mês anterior' }).click();
      const prevName = MONTHS[(now.getMonth() + 11) % 12];
      await card(`Sobra de ${prevName}`).waitFor();
      await page.locator('[data-cycle-section="contas"]').getByText(`pagas com as entradas de ${prevName}`).waitFor();
      await page.getByRole('button', { name: 'Mês atual' }).click();
    },
    page,
  );

  await s.step(
    'pagar direto na linha dos lançamentos',
    async () => {
      await page.getByRole('tab', { name: 'Lançamentos' }).click();
      const row = page.locator('li', { hasText: 'Assinatura Autodesk' }).first();
      await row.getByRole('button', { name: 'Pagar' }).click();
      await page.waitForTimeout(300);
      const first = (await ls(page, 'finance_entries')).filter((x) => x.description === 'Assinatura Autodesk').sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
      ok(first.paid_at, 'baixa não registrada');
    },
    page,
  );

  await s.step(
    'filtro de vencidos (todos os meses)',
    async () => {
      await page.getByRole('combobox', { name: 'Situação' }).click();
      await page.getByRole('option', { name: /Vencidos/ }).click();
      await page.waitForTimeout(300);
      ok((await page.locator('main ul > li').count()) > 0, 'nenhum vencido listado');
    },
    page,
  );

  await s.step(
    'abas Contas, Rentabilidade e Categorias',
    async () => {
      await page.getByRole('tab', { name: /Contas/ }).click();
      await page.getByText('Itaú PJ').first().waitFor();
      await page.getByRole('tab', { name: 'Rentabilidade' }).click();
      await page.getByText('Resultado por projeto').waitFor();
      await page.getByRole('tab', { name: 'Categorias' }).click();
      await page.getByText('Honorários de projeto').first().waitFor();
    },
    page,
  );

  await s.step(
    'projeto: plano de honorários lança as parcelas',
    async () => {
      await page.goto(BASE + '/projetos');
      await page.getByText('CASA S.A.').first().click();
      await page.getByRole('tab', { name: 'Financeiro' }).click();
      await page.getByRole('heading', { name: 'Honorários' }).waitFor();
      await page.getByRole('button', { name: 'Plano de honorários' }).click();
      const d = page.getByRole('dialog');
      await d.getByText('Valor do contrato').waitFor();
      const before = (await ls(page, 'finance_entries')).length;
      await d.getByRole('button', { name: 'Lançar parcelas' }).click();
      await d.waitFor({ state: 'detached' });
      ok((await ls(page, 'finance_entries')).length > before, 'parcelas não lançadas');
    },
    page,
  );

  await s.step(
    'importar extrato OFX: revisão e baixa automática',
    async () => {
      await page.goto(BASE + '/financeiro?aba=lancamentos');
      await page.getByRole('button', { name: 'Importar extrato' }).click();
      const d = page.getByRole('dialog');
      await d.getByLabel('Arquivo do extrato').setInputFiles(FIXTURES + 'extrato.ofx');
      await d.getByText('Prévia · 3 transações').waitFor();
      await d.getByRole('button', { name: /Revisar 3 transações/ }).click();
      await d.getByText(/baixas? em lançamentos existentes/).waitFor();
      await d.getByRole('button', { name: /^Importar \d+/ }).click();
      await d.waitFor({ state: 'detached' });
      ok((await ls(page, 'finance_entries')).filter((e) => e.bank_ref).length >= 3, 'transações sem referência do banco');
    },
    page,
  );

  await s.step(
    'importar o mesmo extrato de novo não duplica',
    async () => {
      await page.getByRole('button', { name: 'Importar extrato' }).click();
      const d = page.getByRole('dialog');
      await d.getByLabel('Arquivo do extrato').setInputFiles(FIXTURES + 'extrato.ofx');
      await d.getByRole('button', { name: /Revisar 3 transações/ }).click();
      await d.getByText('3 já importadas').waitFor();
      ok(await d.getByRole('button', { name: /^Importar 0/ }).isDisabled(), 'importar deveria ficar desativado');
      await d.getByRole('button', { name: 'Cancelar' }).click();
    },
    page,
  );

  await s.step(
    'anexar comprovante a um lançamento',
    async () => {
      await page.getByText('Folha de pagamento').first().click();
      const d = page.getByRole('dialog');
      await d.getByLabel('Anexar arquivo').setInputFiles(FIXTURES + 'nota.pdf');
      await d.getByText('nota.pdf').waitFor();
      await d.getByRole('button', { name: 'Cancelar' }).click();
      const e = (await ls(page, 'finance_entries')).find((x) => x.attachments?.length);
      eq(e?.attachments?.[0]?.name, 'nota.pdf', 'anexo salvo');
      await page.locator('li', { hasText: 'Folha de pagamento' }).first().locator('svg[aria-label*="anexo"]').waitFor();
    },
    page,
  );

  await s.step(
    'novo lançamento com anexo enviado ao salvar',
    async () => {
      await page.getByRole('button', { name: 'Despesa', exact: true }).click();
      const d = page.getByRole('dialog');
      await d.getByPlaceholder(/Aluguel da sala/).fill('Plotagem prancha A1');
      await d.getByLabel('Valor').fill('8500');
      await d.getByLabel('Anexar arquivo').setInputFiles(FIXTURES + 'nota.pdf');
      await d.getByText('enviado ao salvar', { exact: false }).waitFor();
      await d.getByRole('button', { name: 'Lançar' }).click();
      await d.waitFor({ state: 'detached' });
      eq((await ls(page, 'finance_entries')).find((x) => x.description === 'Plotagem prancha A1')?.attachments?.length, 1, 'anexo do novo lançamento');
    },
    page,
  );

  await s.step(
    'relatório mensal gera PDF',
    async () => {
      await page.goto(BASE + '/financeiro');
      await page.getByRole('button', { name: 'Relatório', exact: true }).click();
      await page.getByRole('heading', { name: 'Relatório financeiro' }).waitFor();
      // Relatório na mesma regra: entradas, contas e sobra do próprio mês
      const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
      const curName = MONTHS[new Date().getMonth()];
      for (const t of [`Entradas de ${curName}`, `Contas de ${curName}`, `Sobra de ${curName}`]) await page.getByText(t, { exact: true }).waitFor();
      await page.locator('[data-report-rule]').getByText(`As entradas de ${curName} pagam as contas de ${curName}`, { exact: false }).waitFor();
      await page.emulateMedia({ media: 'print' });
      const pdf = await page.pdf({ format: 'A4' });
      await page.emulateMedia({ media: 'screen' });
      ok(pdf.length > 5000, 'PDF vazio');
    },
    page,
  );

  await s.step(
    'celular: lançamentos',
    async () => {
      const m = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR', storageState: await ctx.storageState() });
      const mp = await m.newPage();
      const errs = [];
      mp.on('pageerror', (e) => errs.push(e.message));
      await mp.goto(BASE + '/financeiro?aba=lancamentos');
      await mp.getByRole('heading', { level: 1, name: 'Financeiro' }).waitFor();
      await mp.getByText('Assinatura Autodesk').first().waitFor();
      ok((await mp.evaluate(() => document.documentElement.scrollWidth)) <= 390, 'página rola para o lado');
      await m.close();
      ok(!errs.length, errs.join(' | '));
    },
    page,
  );

  await s.step(
    'Receber parcela vencida grava a data do pagamento combinada, não a de hoje',
    async () => {
      const day = (n) => new Date(Date.now() + n * 864e5 - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
      const due = day(-40);
      await page.evaluate((d) => {
        const rows = JSON.parse(localStorage.getItem('airos:v1:finance_entries'));
        const base = rows.find((r) => r.kind === 'receita');
        rows.push({ ...base, id: 'e2e-receber', description: 'Honorários teste · parcela antiga', amount: 1234, due_date: d, paid_at: null, series_id: null, installment: null, installments: null, bank_ref: null });
        localStorage.setItem('airos:v1:finance_entries', JSON.stringify(rows));
      }, due);
      await page.goto(BASE + '/financeiro?aba=lancamentos');
      // Parcela de 40 dias atrás: aparece no filtro de vencidos (todos os meses)
      await page.getByRole('combobox', { name: 'Situação' }).click();
      await page.getByRole('option', { name: /Vencidos/ }).click();
      // Na tela, sem "Honorários" na frente
      await page.getByText('teste · parcela antiga', { exact: true }).first().waitFor();
      await page.locator('li', { hasText: 'teste · parcela antiga' }).getByRole('button', { name: 'Receber' }).click();
      await page.waitForTimeout(300);
      eq((await ls(page, 'finance_entries')).find((e) => e.id === 'e2e-receber').paid_at, due, 'data do recebimento');
    },
    page,
  );

  await s.step(
    'acertar parcelas de meses passados: recebidas com a data do dia e ainda em aberto',
    async () => {
      const day = (n) => new Date(Date.now() + n * 864e5 - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
      const now = new Date().toISOString();
      // Como um projeto em andamento cadastrado hoje: parcelas de meses passados
      await page.evaluate(({ rows: extra }) => {
        const rows = JSON.parse(localStorage.getItem('airos:v1:finance_entries'));
        const base = rows.find((r) => r.kind === 'receita');
        for (const x of extra) rows.push({ ...base, series_id: null, installment: null, installments: null, bank_ref: null, ...x });
        localStorage.setItem('airos:v1:finance_entries', JSON.stringify(rows));
      }, {
        rows: [
          { id: 'e2e-old-1', description: 'Honorários CASA NOVA · Entrada', amount: 5000, due_date: day(-90), paid_at: day(0), created_at: now },
          { id: 'e2e-old-2', description: 'Honorários CASA NOVA · Parcela 1', amount: 3000, due_date: day(-60), paid_at: null, created_at: now },
          { id: 'e2e-old-3', description: 'Honorários CASA NOVA · Parcela 2', amount: 3000, due_date: day(-30), paid_at: null, created_at: now },
        ],
      });
      await page.goto(BASE + '/financeiro');
      const notice = page.getByRole('region', { name: 'Parcelas de meses passados para acertar' });
      await notice.getByText(/3 parcelas de meses passados estão contando em/).waitFor();
      await notice.getByRole('button', { name: 'Revisar e acertar' }).click();
      const d = page.getByRole('dialog', { name: /Acertar parcelas de meses passados/ });
      await d.getByText('Ainda como "a receber"').waitFor();
      await d.getByText('Recebidas com a data de hoje').waitFor();
      // A Parcela 2 ainda não foi paga: desmarca
      await d.getByLabel('Acertar CASA NOVA · Parcela 2').click();
      await d.getByRole('button', { name: 'Acertar 2 parcelas' }).click();
      await d.waitFor({ state: 'detached' });
      const rows = await ls(page, 'finance_entries');
      const paid = (id) => rows.find((e) => e.id === id).paid_at;
      eq([paid('e2e-old-1'), paid('e2e-old-2'), paid('e2e-old-3')], [day(-90), day(-60), null], 'parcelas acertadas');
      ok(!(await notice.count()), 'aviso continuou');
    },
    page,
  );

  await ctx.close();
  return s;
}
