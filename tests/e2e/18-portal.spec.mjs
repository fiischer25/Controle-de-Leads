// Portal do cliente: pasta do OneDrive no projeto, criar o acesso na ficha do cliente, o cliente
// abre o link (sem login) e vê projetos, etapas, botão da pasta, aguardando o retorno dele e as
// parcelas; esconder as parcelas, trocar o link, desativar e celular.
import { BASE, eq, FIXTURES, ls, ok, openApp, patchTable, setupAdmin, spec } from './lib.mjs';

const FOLDER = 'https://1drv.ms/f/s!Exemplo-Pasta-Cliente';

export default async function ({ browser }) {
  const s = spec('portal');
  const { ctx, page } = await openApp(browser);

  await s.step(
    'setup: cliente com projeto e parcelas',
    async () => {
      await setupAdmin(page);
      const projects = (await ls(page, 'projects')).filter((p) => p.status !== 'cancelado' && p.status !== 'concluido');
      const tasks = await ls(page, 'tasks');
      const p = projects.find((x) => tasks.filter((t) => t.project_id === x.id).length >= 3);
      ok(p, 'projeto com tarefas');
      const client = (await ls(page, 'clients')).find((c) => c.id === p.client_id);
      const now = new Date();
      const d = (n) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n).toLocaleDateString('sv-SE');
      const entry = (i, o) => ({
        id: `portal-e${i}`, kind: 'receita', description: `Projeto Portal - Parcela ${i}/3`, amount: 2500, due_date: d(0), paid_at: null, account_id: null,
        to_account_id: null, category_id: null, client_id: client.id, project_id: p.id, series_id: 'portal-serie', installment: i, installments: 3,
        document: null, notes: null, created_by: null, created_at: now.toISOString(), updated_at: now.toISOString(), ...o,
      });
      await patchTable(page, 'finance_entries', 'return [...rows.filter((r) => !r.id.startsWith("portal-")), ...arg];', [
        entry(1, { due_date: d(-40), paid_at: d(-41) }),
        entry(2, { due_date: d(-3) }),
        entry(3, { due_date: d(30) }),
      ]);
      // Uma despesa do mesmo cliente não aparece para ele
      await patchTable(page, 'finance_entries', 'rows.push(arg);', entry(9, { id: 'portal-despesa', kind: 'despesa', description: 'Despesa interna' }));
      // Receitas do cliente (as da demonstração + as 3 acima)
      const pids = new Set((await ls(page, 'projects')).filter((x) => x.client_id === client.id && x.status !== 'cancelado').map((x) => x.id));
      const fin = (await ls(page, 'finance_entries')).filter((e) => e.kind === 'receita' && (e.client_id === client.id || pids.has(e.project_id)));
      s.ctx = { project: p, client, installments: fin.length };
    },
    page,
  );

  await s.step(
    'projeto → Informações: pasta do cliente no OneDrive',
    async () => {
      const { project } = s.ctx;
      await page.goto(`${BASE}/projetos/${project.id}?aba=informacoes`);
      const box = page.locator('[data-client-files]');
      await box.waitFor();
      ok((await box.innerText()).includes('O cliente ainda não tem acesso ao portal'), 'aviso do portal');
      await box.getByLabel('Link da pasta no OneDrive').fill('drive.google.com/x');
      await box.getByText('não parece ser do OneDrive').waitFor();
      await box.getByLabel('Link da pasta no OneDrive').fill(FOLDER);
      await box.getByRole('button', { name: 'Salvar' }).click();
      await box.locator('[data-client-files-link]').waitFor();
      eq(await box.locator('[data-client-files-link]').getAttribute('href'), FOLDER, 'link salvo');
      eq((await ls(page, 'projects')).find((p) => p.id === project.id).client_files_url, FOLDER, 'gravado no projeto');
      // Documentos: tudo o que for anexado aparece para o cliente
      const docs = page.locator('section[aria-labelledby="info-documentos"]');
      await docs.locator('[data-documents-portal-note]').getByText('Aparece para o cliente quando ele tiver acesso ao portal.').waitFor();
      const before = ((await ls(page, 'projects')).find((p) => p.id === project.id).attachments ?? []).length;
      await page.getByLabel('Anexar documento ao projeto').setInputFiles(FIXTURES + 'nota.pdf');
      await docs.getByText('nota.pdf').waitFor();
      eq(((await ls(page, 'projects')).find((p) => p.id === project.id).attachments ?? []).length, before + 1, 'documento anexado');
      s.ctx.docs = before + 1;
      await box.getByRole('link', { name: 'Criar acesso' }).click();
      await page.waitForURL(new RegExp(`/clientes/${s.ctx.client.id}`));
    },
    page,
  );

  await s.step(
    'ficha do cliente: criar o acesso e copiar o link',
    async () => {
      const box = page.locator('[data-client-portal-admin]');
      await box.waitFor();
      ok((await box.locator(`[data-portal-folder="sim"]`).count()) >= 1, 'projeto com pasta');
      await box.getByRole('button', { name: 'Criar acesso' }).click();
      const link = box.locator('[data-portal-link]');
      await link.waitFor();
      const url = await link.inputValue();
      ok(new RegExp(`^${BASE}/portal/[A-Za-z2-9]{32}$`).test(url), `link: ${url}`);
      const c = (await ls(page, 'clients')).find((x) => x.id === s.ctx.client.id);
      eq([c.portal_enabled, c.portal_finance, url.endsWith(c.portal_token)], [true, true, true], 'acesso gravado');
      await box.getByText('O cliente ainda não abriu o link.').waitFor();
      ok(await box.getByRole('link', { name: 'WhatsApp' }).count() || !(s.ctx.client.phone || '').replace(/\D/g, ''), 'enviar pelo WhatsApp');
      s.ctx.url = url;
      s.ctx.token = c.portal_token;
    },
    page,
  );

  await s.step(
    'projeto → Atas: uma ata para o cliente e uma só do escritório',
    async () => {
      const { project } = s.ctx;
      await page.goto(`${BASE}/projetos/${project.id}?aba=atas`);
      const tab = page.locator('[data-project-minutes]');
      await tab.getByText('Nenhuma ata registrada').waitFor();
      await tab.getByRole('button', { name: 'Nova ata' }).click();
      let dialog = page.getByRole('dialog');
      await dialog.getByPlaceholder('Ex.: Apresentação do estudo preliminar').fill('Apresentação do estudo');
      await dialog.getByPlaceholder('O que foi apresentado e conversado').fill('Plantas e volumetria.');
      await dialog.getByPlaceholder('O que ficou aprovado ou definido').fill('Aprovada a planta do térreo.');
      await dialog.getByPlaceholder('Quem faz o quê e até quando').fill('Escritório envia a revisão.');
      await dialog.getByPlaceholder('Link do arquivo no OneDrive').fill('1drv.ms/b/ata-exemplo');
      await dialog.getByRole('button', { name: 'Registrar ata' }).click();
      await tab.locator('[data-minute="Apresentação do estudo"] [data-minute-shared="sim"]').waitFor();
      // Ata interna: não vai para o cliente
      await tab.getByRole('button', { name: 'Nova ata' }).click();
      dialog = page.getByRole('dialog');
      await dialog.getByPlaceholder('Ex.: Apresentação do estudo preliminar').fill('Alinhamento interno');
      await dialog.getByRole('switch').click();
      await dialog.getByRole('button', { name: 'Registrar ata' }).click();
      await tab.locator('[data-minute="Alinhamento interno"] [data-minute-shared="nao"]').waitFor();
      const saved = (await ls(page, 'projects')).find((p) => p.id === project.id).meeting_minutes;
      eq(saved.map((m) => [m.title, m.shared]).sort(), [['Alinhamento interno', false], ['Apresentação do estudo', true]], 'atas gravadas');
      eq(saved.find((m) => m.shared).file_url, 'https://1drv.ms/b/ata-exemplo', 'link do PDF');
      // Editar
      await tab.getByRole('button', { name: 'Editar Apresentação do estudo' }).click();
      await page.getByRole('dialog').getByPlaceholder('Cliente, arquiteto, engenheiro…').fill('Cliente e arquiteta');
      await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click();
      await tab.locator('[data-minute="Apresentação do estudo"]').getByText('Cliente e arquiteta').waitFor();
    },
    page,
  );

  await s.step(
    'o cliente abre o link: visão geral, cronograma, atas e pagamentos (sem login e sem menu)',
    async () => {
      const { project, client } = s.ctx;
      await page.goto(s.ctx.url);
      const portal = page.locator('[data-client-portal]');
      eq(await portal.locator('[data-portal-greeting]').innerText(), client.name.trim().split(/\s+/)[0], 'saudação');
      await portal.getByRole('heading', { level: 1, name: project.name }).waitFor();
      ok(!(await page.locator('nav[aria-label="Navegação principal"]').count()), 'sem o menu do sistema');
      eq(await portal.locator('[data-portal-files]').getAttribute('href'), FOLDER, 'botão da pasta');
      ok((await portal.locator('[data-portal-files]').innerText()).includes('Abrir arquivos do projeto'), 'texto do botão');
      ok(/^\d+%$/.test(await portal.locator('[data-portal-progress]').innerText()), 'andamento');
      const main = portal.locator(`[data-portal-project="${project.name}"]`);
      ok((await main.locator('[data-portal-phase]').count()) >= 1, 'etapas');
      eq(await main.locator('[data-portal-phase][data-state="current"]').count(), 1, 'uma etapa atual');
      await main.getByLabel('Última reunião').getByText('Apresentação do estudo').waitFor();
      eq((await page.title()).startsWith('Portal do cliente'), true, 'título');

      // Cronograma: uma linha por etapa, com início e fim
      await portal.getByRole('tab', { name: 'Cronograma' }).click();
      await page.waitForURL(/aba=cronograma/);
      const rows = portal.locator('[data-portal-schedule] [data-schedule-row]');
      eq(await rows.count(), await ls(page, 'tasks').then((t) => new Set(t.filter((x) => x.project_id === project.id).map((x) => x.phase || 'Geral')).size), 'etapas no cronograma');
      const first = rows.first();
      ok((await first.getAttribute('data-start')) <= (await first.getAttribute('data-end')), 'início antes do fim');
      ok(/\d{2}\/\d{2} → \d{2}\/\d{2} · \d+ dias?/.test(await first.innerText()), `datas: ${await first.innerText()}`);

      // Documentos do projeto: os mesmos de Informações → Documentos, e abrem
      await portal.getByRole('tab', { name: 'Visão geral' }).click();
      await main.getByLabel('Documentos recentes').getByText('nota.pdf').waitFor();
      await portal.getByRole('tab', { name: /^Atas e documentos/ }).click();
      const docs = portal.locator('[data-portal-documents] [data-portal-document]');
      await docs.first().waitFor();
      eq(await docs.count(), s.ctx.docs, 'documentos no portal');
      const doc = portal.locator('[data-portal-document="nota.pdf"]');
      ok((await doc.innerText()).includes('PDF'), 'tipo do documento');
      // Abre o link temporário do arquivo em nova aba (aqui, só guardamos o endereço)
      await page.evaluate(() => {
        window.open = () => ({ location: { set href(v) { window.__opened = v; } }, close() {} });
      });
      await doc.getByRole('button').click();
      await page.waitForFunction(() => String(window.__opened || '').startsWith('blob:'));

      // Atas: só a visível para o cliente
      const minutes = portal.locator('[data-portal-minute]');
      await minutes.first().waitFor();
      eq(await minutes.count(), 1, 'uma ata para o cliente');
      ok((await minutes.innerText()).includes('Aprovada a planta do térreo.'), 'decisões');
      eq(await minutes.locator('[data-portal-minute-file]').getAttribute('href'), 'https://1drv.ms/b/ata-exemplo', 'PDF da ata');
      ok(!(await portal.innerText()).includes('Alinhamento interno'), 'ata interna escondida');

      // Pagamentos: só as receitas do cliente
      await portal.getByRole('tab', { name: 'Pagamentos' }).click();
      const fin = portal.locator('[data-portal-finance]');
      await fin.waitFor();
      eq(await fin.locator('[data-portal-installment]').count(), s.ctx.installments, 'parcelas (sem a despesa)');
      ok(s.ctx.installments >= 3, 'parcelas do teste');
      ok((await fin.locator('[data-portal-installment="pago"]').count()) >= 1, 'paga');
      ok((await fin.locator('[data-portal-installment="vencida"]').count()) >= 1, 'vencida');
      ok((await fin.innerText()).includes('vencido'), 'aviso de vencida');
      ok(!(await portal.innerText()).includes('Despesa interna'), 'despesa escondida');
    },
    page,
  );

  await s.step(
    'aguardando o retorno do cliente aparece no portal',
    async () => {
      const { project } = s.ctx;
      const start = new Date(Date.now() - 6 * 86400000).toLocaleDateString('sv-SE');
      await patchTable(
        page,
        'projects',
        'return rows.map((r) => (r.id === arg.id ? { ...r, macro_stage: "Aguardando retorno cliente", client_waits: [{ phase: arg.phase, started_at: arg.start, ended_at: null }] } : r));',
        { id: project.id, phase: 'Estudo preliminar', start },
      );
      await page.goto(s.ctx.url);
      const notice = page.locator('[data-portal-waiting]');
      await notice.waitFor();
      eq(await notice.getAttribute('data-portal-waiting'), '6', 'dias com o cliente');
      ok((await notice.innerText()).includes('Aguardando seu retorno'), 'aviso');
      eq(await page.locator('[data-portal-stage]').innerText(), 'Estudo preliminar', 'etapa atual = etapa em análise');
      // Tempo com o cliente por etapa: um período já fechado, o atual e uma pausa (que o cliente não vê)
      const phases = [...new Set((await ls(page, 'tasks')).filter((t) => t.project_id === project.id).sort((a, b) => a.position - b.position).map((t) => t.phase || 'Geral'))];
      const day = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('sv-SE');
      await patchTable(
        page,
        'projects',
        'rows.forEach((p) => { if (p.id === arg.id) p.client_waits = [{ phase: arg.first, started_at: arg.a, ended_at: arg.b }, { phase: arg.first, started_at: arg.c, ended_at: arg.d, kind: "pause" }, ...p.client_waits]; });',
        { id: project.id, first: phases[0], a: day(-60), b: day(-30), c: day(-29), d: day(-20) },
      );
      await page.goto(s.ctx.url);
      const card = page.locator('[data-portal-analysis]');
      await card.waitFor();
      eq(await card.getAttribute('data-portal-analysis'), '36', 'total com o cliente (30 + 6, sem a pausa)');
      ok((await card.innerText()).includes(phases[0]), 'etapa no quadro');
      const row = page.locator(`[data-portal-phase="${phases[0]}"] [data-phase-analysis]`);
      eq(await row.getAttribute('data-phase-analysis'), '30', 'dias na etapa');
      ok((await row.innerText()).includes('Ficou com você para análise por 30 dias'), 'texto da etapa');
      await page.getByRole('tab', { name: 'Cronograma' }).click();
      ok((await page.locator(`[data-schedule-row="${phases[0]}"]`).innerText()).includes('com você 30 dias'), 'cronograma');
      // Pausa a pedido do cliente (5 dias) entra no tempo com ele; a interna não
      await patchTable(
        page,
        'projects',
        'rows.forEach((p) => { if (p.id === arg.id) p.client_waits = [...p.client_waits, { phase: arg.phase, started_at: arg.a, ended_at: arg.b, kind: "client_pause" }]; });',
        { id: project.id, phase: phases[1], a: day(-15), b: day(-10) },
      );
      await page.goto(s.ctx.url);
      eq(await page.locator('[data-portal-analysis]').getAttribute('data-portal-analysis'), '41', 'total com a pausa do cliente');
      const cp = page.locator(`[data-portal-phase="${phases[1]}"] [data-phase-client-pause]`);
      ok((await cp.innerText()).includes('Ficou pausado a seu pedido por 5 dias'), 'pausa do cliente na etapa');
      ok((await page.locator('[data-portal-analysis]').innerText()).includes('Pausa a seu pedido: 5 dias'), 'resumo da pausa');
    },
    page,
  );

  await s.step(
    'escritório: visto pelo cliente, esconder parcelas, novo link e desativar',
    async () => {
      const { client } = s.ctx;
      await page.goto(`${BASE}/clientes/${client.id}`);
      const box = page.locator('[data-client-portal-admin]');
      await box.waitFor();
      ok((await box.locator('[data-portal-viewed]').innerText()).startsWith('Aberto pelo cliente em'), 'visto pelo cliente');
      await box.getByRole('switch').click();
      await page.waitForFunction((id) => JSON.parse(localStorage.getItem('airos:v1:clients')).find((c) => c.id === id).portal_finance === false, client.id);
      await page.goto(s.ctx.url + '?aba=pagamentos');
      await page.locator('[data-portal-project]').first().waitFor();
      eq(await page.locator('[data-portal-finance]').count(), 0, 'parcelas escondidas');
      eq(await page.getByRole('tab', { name: 'Pagamentos' }).count(), 0, 'sem a aba Pagamentos');

      // Novo link: o anterior para de funcionar
      await page.goto(`${BASE}/clientes/${client.id}`);
      await box.getByRole('button', { name: 'Gerar novo link' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Gerar novo link' }).click();
      await page.waitForFunction(([id, old]) => JSON.parse(localStorage.getItem('airos:v1:clients')).find((c) => c.id === id).portal_token !== old, [client.id, s.ctx.token]);
      const next = await box.locator('[data-portal-link]').inputValue();
      ok(next !== s.ctx.url, 'link trocado');
      await page.goto(s.ctx.url);
      await page.locator('[data-portal-invalid]').waitFor();
      await page.goto(next);
      await page.locator('[data-portal-project]').first().waitFor();

      // Desativar
      await page.goto(`${BASE}/clientes/${client.id}`);
      await box.getByRole('button', { name: 'Desativar acesso' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Desativar' }).click();
      await box.getByRole('button', { name: 'Reativar acesso' }).waitFor();
      await page.goto(next);
      await page.locator('[data-portal-invalid]').getByText('Link indisponível').waitFor();
      s.ctx.next = next;
    },
    page,
  );

  await s.step(
    'celular: portal sem rolagem para o lado',
    async () => {
      const { client } = s.ctx;
      await page.goto(`${BASE}/clientes/${client.id}`);
      await page.locator('[data-client-portal-admin]').getByRole('button', { name: 'Reativar acesso' }).click();
      await page.locator('[data-portal-link]').waitFor();
      const m = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR', hasTouch: true, isMobile: true, storageState: await ctx.storageState() });
      const mp = await m.newPage();
      await mp.goto(s.ctx.next);
      await mp.locator('[data-portal-files]').first().waitFor();
      eq(await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0, 'rolagem horizontal');
      await m.close();
    },
    page,
  );

  await ctx.close();
  return s;
}
