// Portal do cliente: pasta do OneDrive no projeto, criar o acesso na ficha do cliente, o cliente
// abre o link (sem login) e vê projetos, etapas, botão da pasta, aguardando o retorno dele e as
// parcelas; esconder as parcelas, trocar o link, desativar e celular.
import { BASE, eq, ls, ok, openApp, patchTable, setupAdmin, spec } from './lib.mjs';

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
    'o cliente abre o link: projetos, etapas, pasta e parcelas (sem login e sem menu)',
    async () => {
      const { project, client } = s.ctx;
      await page.goto(s.ctx.url);
      const portal = page.locator('[data-client-portal]');
      await portal.getByRole('heading', { name: `Olá, ${client.name.trim().split(/\s+/)[0]}` }).waitFor();
      ok(!(await page.locator('nav[aria-label="Navegação principal"]').count()), 'sem o menu do sistema');
      const card = portal.locator(`[data-portal-project="${project.name}"]`);
      await card.waitFor();
      eq(await card.locator('[data-portal-files]').getAttribute('href'), FOLDER, 'botão da pasta');
      ok((await card.locator('[data-portal-files]').innerText()).includes('Abrir arquivos do projeto'), 'texto do botão');
      ok((await card.locator('[data-portal-phase]').count()) >= 1, 'etapas');
      eq(await card.locator('[data-portal-phase][data-state="current"]').count(), 1, 'uma etapa atual');
      ok(/^\d+%$/.test(await card.locator('[data-portal-progress]').innerText()), 'andamento');
      // Parcelas: só as receitas do cliente
      const fin = portal.locator('[data-portal-finance]');
      await fin.waitFor();
      eq(await fin.locator('[data-portal-installment]').count(), s.ctx.installments, 'parcelas (sem a despesa)');
      ok(s.ctx.installments >= 3, 'parcelas do teste');
      ok((await fin.locator('[data-portal-installment="pago"]').count()) >= 1, 'paga');
      ok((await fin.locator('[data-portal-installment="vencida"]').count()) >= 1, 'vencida');
      ok((await fin.innerText()).includes('vencido'), 'aviso de vencida');
      ok(!(await portal.innerText()).includes('Despesa interna'), 'despesa escondida');
      eq((await page.title()).startsWith('Portal do cliente'), true, 'título');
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
      await page.reload();
      const card = page.locator(`[data-portal-project="${project.name}"]`);
      const notice = card.locator('[data-portal-waiting]');
      await notice.waitFor();
      eq(await notice.getAttribute('data-portal-waiting'), '6', 'dias com o cliente');
      ok((await notice.innerText()).includes('Aguardando seu retorno'), 'aviso');
      eq(await card.locator('[data-portal-stage]').innerText(), 'Estudo preliminar', 'etapa atual = etapa em análise');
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
      await page.goto(s.ctx.url);
      await page.locator('[data-portal-project]').first().waitFor();
      eq(await page.locator('[data-portal-finance]').count(), 0, 'parcelas escondidas');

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
