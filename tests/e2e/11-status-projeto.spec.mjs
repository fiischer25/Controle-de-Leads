// Status do projeto: automático pelas tarefas, definido à mão (Obra) fica, volta ao automático,
// aviso ao concluir todas as tarefas (Finalizado ou Obra), status na lista de projetos e menu de
// status das últimas tarefas da tabela por etapas sem cortar; detalhes e ordenação da lista.
import { BASE, eq, ls, ok, openApp, patchTable, setupAdmin, spec } from './lib.mjs';

export default async function ({ browser }) {
  const s = spec('status-projeto');
  const { ctx, page } = await openApp(browser);
  let pid;

  const project = async () => (await ls(page, 'projects')).find((p) => p.id === pid);
  const statusBox = () => page.getByRole('combobox', { name: 'Status do projeto' });
  const pickStatus = async (label) => {
    await statusBox().click();
    await page.getByRole('option', { name: label, exact: true }).click();
    await page.waitForTimeout(200);
  };

  await s.step('setup', async () => {
    await setupAdmin(page);
    const types = await ls(page, 'project_types');
    const interiores = types.find((t) => t.name === 'Interiores');
    pid = (await ls(page, 'projects')).find((p) => p.project_type_id === interiores.id && p.status === 'em_andamento').id;
  }, page);

  await s.step(
    'lista de projetos mostra o status de cada projeto',
    async () => {
      await page.goto(BASE + '/projetos');
      // Tabela: uma linha por projeto, informações em colunas (rola para o lado)
      const row = page.locator(`[data-project-row="${pid}"]`);
      // Status da lista: a etapa macro, com o indicador verde do status interno (Em andamento)
      await row.getByRole('img', { name: 'Status do projeto: Em andamento' }).first().waitFor();
      eq(await row.locator('[data-project-stage]').getAttribute('data-stage-auto'), 'sim', 'etapa automática');
      // Detalhes sem abrir o projeto, focados em prazos (sem financeiro)
      await row.locator('[data-manager]').waitFor();
      ok(/^\d+\/\d+/.test(await row.locator('[data-tasks]').innerText()), 'tarefas concluídas/total');
      ok(/\d+h/.test(await row.locator('[data-hours]').innerText()), 'horas registradas');
      ok((await page.locator('[data-next-deadline]').count()) > 0, 'próximo prazo na lista');
      ok(!/Honorários|recebid|R\$/.test(await page.locator('[data-projects-table]').innerText()), 'financeiro na lista de projetos');
      for (const h of ['Status', 'Progresso', 'Entrega', 'Alerta', 'Próximo prazo', 'Responsável', 'Equipe', 'Tarefas', 'Horas']) {
        await page.getByRole('columnheader', { name: h, exact: true }).waitFor();
      }
      await page.getByRole('combobox', { name: 'Ordenar' }).click();
      await page.getByRole('option', { name: 'Nome', exact: true }).click();
      const names = await page.locator('[data-project-name]').allInnerTexts();
      eq(names, [...names].sort((a, b) => a.localeCompare(b)), 'ordem por nome');
      await page.getByRole('tab', { name: /^Finalizados/ }).waitFor();
      // Clicar na linha abre o projeto; os cartões continuam disponíveis
      await row.locator('[data-tasks]').click();
      await page.waitForURL(new RegExp(`/projetos/${pid}$`));
      await page.goto(BASE + '/projetos');
      await page.getByRole('button', { name: 'Ver em cartões' }).click();
      await page.locator(`a[href="/projetos/${pid}"] [data-project-facts]`).waitFor();
      await page.reload();
      await page.locator(`a[href="/projetos/${pid}"] [data-project-facts]`).waitFor();
      await page.getByRole('button', { name: 'Ver em tabela' }).click();
      await page.locator('[data-projects-table]').waitFor();
    },
    page,
  );

  await s.step(
    'status da lista: etapa macro, reunião com cliente e cor pelo status interno',
    async () => {
      await page.goto(BASE + '/projetos');
      const row = page.locator(`[data-project-row="${pid}"]`);
      const name = (await project()).name;
      const picker = () => row.getByRole('button', { name: new RegExp(`^Etapa de ${name}: `) });
      const auto = await picker().getAttribute('data-project-stage');
      ok(auto && auto.length > 0, 'etapa automática vazia');
      // Reunião com cliente (sem abrir o projeto)
      await picker().click();
      const menu = page.getByRole('menu', { name: `Etapa de ${name}` });
      await menu.getByRole('menuitemradio', { name: 'Reunião com cliente' }).click();
      await page.waitForTimeout(200);
      eq((await project()).macro_stage, 'Reunião com cliente', 'etapa salva');
      ok(new URL(page.url()).pathname === '/projetos', 'abriu o projeto ao escolher a etapa');
      eq(await picker().getAttribute('data-project-stage'), 'Reunião com cliente', 'etapa na lista');
      // Obra também é uma opção fixa do menu
      await picker().click();
      await menu.getByRole('menuitemradio', { name: 'Obra', exact: true }).click();
      await page.waitForTimeout(200);
      eq((await project()).macro_stage, 'Obra', 'obra na lista');
      eq(await picker().getAttribute('data-project-stage'), 'Obra', 'obra na lista (tela)');
      // Obra na lista também muda o status interno, e a linha fica em marrom claro
      eq([(await project()).status, (await project()).status_manual], ['obra', true], 'status interno em obra');
      eq(await row.getAttribute('data-project-obra'), 'sim', 'linha de obra');
      ok(/bg-sand-100/.test(await row.getAttribute('class')), 'linha de obra sem cor');
      await row.locator('[data-project-dot="obra"]').waitFor();
      // Depois muda para uma etapa (LD - Levantamento de Dados, a primeira do modelo)
      await picker().click();
      const phases = await menu.getByRole('menuitemradio').allInnerTexts();
      const stagesOnly = phases.filter((t) => !['Reunião com cliente', 'Aguardando retorno cliente', 'Aguardando prefeitura', 'Obra', 'Em pausa', 'Pausa do cliente', 'Finalizado'].includes(t) && !/^Automático/.test(t));
      const ld = stagesOnly.find((t) => /^LD - /.test(t)) ?? stagesOnly[0];
      await menu.getByRole('menuitemradio', { name: ld, exact: true }).click();
      await page.waitForTimeout(200);
      eq((await project()).macro_stage, ld, 'etapa escolhida');
      // Saiu de Obra: o status interno volta a seguir as tarefas e a linha volta ao normal
      eq([(await project()).status, (await project()).status_manual], ['em_andamento', false], 'status interno depois de sair de obra');
      eq(await row.getAttribute('data-project-obra'), null, 'linha ainda marcada como obra');
      await page.reload();
      eq(await picker().getAttribute('data-project-stage'), ld, 'etapa depois de recarregar');
      eq(await picker().getAttribute('data-stage-auto'), 'nao', 'etapa à mão');
      // Status interno pausado: indicador laranja, sozinho; a etapa continua
      await patchTable(page, 'projects', "rows.forEach((p) => { if (p.id === arg) p.status = 'pausado'; });", pid);
      await page.reload();
      await row.locator('[data-project-dot="pausado"]').waitFor();
      ok(/warning-solid/.test(await row.locator('[data-project-dot="pausado"]').getAttribute('class')), 'pausado sem laranja');
      eq(await picker().getAttribute('data-project-stage'), ld, 'etapa depois de pausar');
      await patchTable(page, 'projects', "rows.forEach((p) => { if (p.id === arg) p.status = 'em_andamento'; });", pid);
      await page.reload();
      ok(/success-solid/.test(await row.locator('[data-project-dot="em_andamento"]').getAttribute('class')), 'em andamento sem verde');
      // Cartões mostram a mesma etapa
      await page.getByRole('button', { name: 'Ver em cartões' }).click();
      await page.locator(`a[href="/projetos/${pid}"] [data-project-stage="${ld}"]`).waitFor();
      await page.getByRole('button', { name: 'Ver em tabela' }).click();
      // Volta ao automático
      await picker().click();
      await menu.getByRole('menuitemradio', { name: /^Automático/ }).click();
      await page.waitForTimeout(200);
      eq((await project()).macro_stage, null, 'automático');
      eq(await picker().getAttribute('data-project-stage'), auto, 'etapa automática de volta');
    },
    page,
  );

  await s.step(
    'aguardando cliente: quem conta os dias é a tarefa (na etapa dela), não o status da lista',
    async () => {
      await page.goto(BASE + '/projetos');
      const row = page.locator(`[data-project-row="${pid}"]`);
      const name = (await project()).name;
      const picker = () => row.getByRole('button', { name: new RegExp(`^Etapa de ${name}: `) });
      const day = (n) => new Date(Date.now() + n * 864e5 - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
      // Na lista é só a marcação: não conta dias
      await picker().click();
      await page.getByRole('menu', { name: `Etapa de ${name}` }).getByRole('menuitemradio', { name: 'Aguardando retorno cliente' }).click();
      await page.waitForTimeout(200);
      let p = await project();
      eq([p.macro_stage, p.client_waits ?? []], ['Aguardando retorno cliente', []], 'lista não conta dias');
      // Dentro do projeto: a tarefa fica "Aguardando cliente" e conta para a etapa dela
      const task = (await ls(page, 'tasks')).filter((t) => t.project_id === pid).sort((a, b) => a.position - b.position)[0];
      const phase = task.phase || 'Geral';
      await page.goto(`${BASE}/projetos/${pid}`);
      await page.getByRole('button', { name: new RegExp(`^Status de ${task.title}: `) }).first().click();
      await page.getByRole('button', { name: 'Aguardando cliente', exact: true }).click();
      await page.waitForTimeout(300);
      p = await project();
      eq(p.client_waits, [{ phase, started_at: day(0), ended_at: null, task_id: task.id }], 'período da tarefa na etapa');
      eq((await ls(page, 'tasks')).find((t) => t.id === task.id).status, 'waiting', 'status da tarefa');
      // Cinco dias depois
      await patchTable(page, 'projects', `rows.forEach((x) => { if (x.id === arg) x.client_waits[0].started_at = '${day(-5)}'; });`, pid);
      await page.reload();
      const banner = page.getByRole('region', { name: 'Aguardando retorno do cliente' });
      await banner.getByText('há 5 dias').waitFor();
      await banner.getByText(phase, { exact: true }).waitFor();
      ok((await banner.innerText()).includes('(1 tarefa)'), 'tarefas aguardando');
      await page.locator(`[data-phase-wait="${phase}"]`).getByText('Com o cliente há 5 dias').waitFor();
      await page.getByRole('region', { name: 'Etapas' }).getByText('cliente: 5 dias').waitFor();
      eq(await page.locator(`[data-stop-phase="${phase}"]`).getAttribute('data-client-days'), '5', 'tempo parado na etapa');
      await page.goto(BASE + '/projetos');
      await row.locator('[data-wait-days="5"]').getByText('há 5 dias').waitFor();
      // O cliente retornou: a tarefa volta para Em andamento, o período fecha e a lista volta ao automático
      await page.goto(`${BASE}/projetos/${pid}`);
      await banner.getByRole('button', { name: 'Cliente retornou' }).click();
      await banner.waitFor({ state: 'detached' });
      p = await project();
      eq([p.macro_stage ?? null, p.client_waits[0].ended_at], [null, day(0)], 'retorno do cliente');
      eq((await ls(page, 'tasks')).find((t) => t.id === task.id).status, 'doing', 'tarefa em andamento');
      await page.locator(`[data-phase-wait="${phase}"]`).getByText('Cliente analisou por 5 dias').waitFor();
      await page.goto(BASE + '/projetos');
      eq(await picker().getAttribute('data-stage-auto'), 'sim', 'lista de volta ao automático');
      ok(!(await row.locator('[data-wait-days]').count()), 'dias com o cliente ainda na lista');
      // Volta ao estado de antes para os próximos passos
      await patchTable(page, 'projects', "rows.forEach((x) => { if (x.id === arg) Object.assign(x, { client_waits: [], status: 'nao_iniciado', status_manual: false }); });", pid);
      await patchTable(page, 'tasks', `rows.forEach((t) => { if (t.id === '${task.id}') Object.assign(t, { status: '${task.status}' }); });`, null);
    },
    page,
  );

  await s.step(
    'aguardando prefeitura: conta pela tarefa, à parte do cliente; na lista é só a marcação',
    async () => {
      await page.goto(BASE + '/projetos');
      const row = page.locator(`[data-project-row="${pid}"]`);
      const name = (await project()).name;
      const picker = () => row.getByRole('button', { name: new RegExp(`^Etapa de ${name}: `) });
      const day = (n) => new Date(Date.now() + n * 864e5 - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
      await picker().click();
      await page.getByRole('menu', { name: `Etapa de ${name}` }).getByRole('menuitemradio', { name: 'Aguardando prefeitura' }).click();
      await page.waitForTimeout(200);
      let p = await project();
      eq([p.macro_stage, p.client_waits ?? []], ['Aguardando prefeitura', []], 'lista não conta dias');
      const task = (await ls(page, 'tasks')).filter((t) => t.project_id === pid).sort((a, b) => a.position - b.position)[1];
      const phase = task.phase || 'Geral';
      await page.goto(`${BASE}/projetos/${pid}`);
      await page.getByRole('button', { name: new RegExp(`^Status de ${task.title}: `) }).first().click();
      await page.getByRole('button', { name: 'Aguardando prefeitura', exact: true }).click();
      await page.waitForTimeout(300);
      p = await project();
      eq(p.client_waits, [{ phase, started_at: day(0), ended_at: null, task_id: task.id, kind: 'city' }], 'período na prefeitura');
      await patchTable(page, 'projects', `rows.forEach((x) => { if (x.id === arg) x.client_waits[0].started_at = '${day(-12)}'; });`, pid);
      await page.reload();
      const banner = page.getByRole('region', { name: 'Aguardando a prefeitura' });
      await banner.getByText('há 12 dias').waitFor();
      eq(await page.getByRole('region', { name: 'Aguardando retorno do cliente' }).count(), 0, 'não é aviso do cliente');
      await page.locator(`[data-phase-city="${phase}"]`).getByText('Na prefeitura há 12 dias').waitFor();
      await page.getByRole('region', { name: 'Etapas' }).getByText('prefeitura: 12 dias').waitFor();
      const stop = page.locator(`[data-stop-phase="${phase}"]`);
      eq([await stop.getAttribute('data-city-days'), await stop.getAttribute('data-client-days')], ['12', '0'], 'tempo parado');
      await page.goto(BASE + '/projetos');
      eq(await row.locator('[data-wait-days]').getAttribute('data-wait-kind'), 'city', 'dias na lista');
      // A prefeitura retornou: a tarefa volta para Em andamento e a lista volta ao automático
      await page.goto(`${BASE}/projetos/${pid}`);
      await banner.getByRole('button', { name: 'Prefeitura retornou' }).click();
      await banner.waitFor({ state: 'detached' });
      p = await project();
      eq([p.macro_stage ?? null, p.client_waits[0].ended_at], [null, day(0)], 'prefeitura retornou');
      eq((await ls(page, 'tasks')).find((t) => t.id === task.id).status, 'doing', 'tarefa em andamento');
      await page.locator(`[data-phase-city="${phase}"]`).getByText('Prefeitura levou 12 dias').waitFor();
      await patchTable(page, 'projects', "rows.forEach((x) => { if (x.id === arg) Object.assign(x, { client_waits: [], status: 'nao_iniciado', status_manual: false }); });", pid);
      await patchTable(page, 'tasks', `rows.forEach((t) => { if (t.id === '${task.id}') Object.assign(t, { status: '${task.status}' }); });`, null);
      // O próximo passo começa na lista de projetos
      await page.goto(BASE + '/projetos');
    },
    page,
  );

  await s.step(
    'alerta: tarefa em andamento com prazo perto ou atrasada',
    async () => {
      const day = (n) => new Date(Date.now() + n * 864e5 - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
      // Só uma tarefa em andamento, vencendo daqui a 2 dias; as outras abertas sem prazo
      await patchTable(page, 'tasks', `let first = true; rows.forEach((t) => { if (t.project_id !== arg || t.status === 'done') return; if (first) { t.status = 'doing'; t.due_date = '${day(2)}'; t.title = 'Detalhamento de Forro'; first = false; } else { t.status = 'todo'; t.due_date = null; } });`, pid);
      await page.reload();
      const row = page.locator(`[data-project-row="${pid}"]`);
      const alert = row.locator('[data-deadline-alert]');
      await alert.waitFor();
      eq(await alert.getAttribute('data-deadline-alert'), 'perto', 'tipo do alerta');
      ok(/Em andamento e vence em 2 dias .*: Detalhamento de Forro/.test(await alert.innerText()), await alert.innerText());
      // Filtro pelo alerta, a partir do resumo do topo
      await page.getByRole('button', { name: /tarefa em andamento vence em até 3 dias/ }).click();
      eq(await page.locator('[data-project-row]').count(), 1, 'projetos com alerta');
      // Atrasada vira alerta vermelho
      await patchTable(page, 'tasks', `rows.forEach((t) => { if (t.project_id === arg && t.status === 'doing') t.due_date = '${day(-1)}'; });`, pid);
      await page.reload();
      await page.locator(`[data-project-row="${pid}"] [data-deadline-alert="atrasada"]`).getByText(/Em andamento e atrasada/).waitFor();
      // Entrega do projeto perto: alerta próprio; sem prazo e cidade não aparecem
      const city = (await project()).site_city;
      await patchTable(page, 'projects', `rows.forEach((p) => { if (p.id === arg) p.due_date = '${day(3)}'; });`, pid);
      await page.reload();
      const card = page.locator(`[data-project-row="${pid}"]`);
      await card.locator('[data-project-deadline-alert="perto"]').getByText(/Entrega do projeto em 3 dias/).waitFor();
      await patchTable(page, 'projects', "rows.forEach((p) => { if (p.id === arg) p.due_date = null; });", pid);
      await page.reload();
      await card.waitFor();
      ok(!(await card.getByText('Sem prazo').count()), '"Sem prazo" no cartão');
      ok(!(await card.locator('[data-project-deadline-alert]').count()), 'alerta de entrega sem prazo');
      if (city) ok(!(await card.getByText(city, { exact: false }).count()), 'cidade no cartão');
    },
    page,
  );

  await s.step(
    'status automático: segue as tarefas',
    async () => {
      await patchTable(page, 'tasks', "rows.forEach((t) => { if (t.project_id === arg) t.status = 'todo'; });", pid);
      await patchTable(page, 'projects', "rows.forEach((p) => { if (p.id === arg) { p.status = 'nao_iniciado'; p.status_manual = false; } });", pid);
      await page.goto(`${BASE}/projetos/${pid}`);
      const first = page.getByRole('button', { name: /^Status de / }).first();
      await first.click();
      await page.getByRole('button', { name: 'Em andamento', exact: true }).click();
      await page.waitForTimeout(300);
      eq((await project()).status, 'em_andamento', 'status depois da primeira tarefa');
    },
    page,
  );

  await s.step(
    'status de tarefa "Reunião agendada"',
    async () => {
      const first = page.getByRole('button', { name: /^Status de / }).first();
      const title = (await ls(page, 'tasks')).find((t) => t.project_id === pid && t.status === 'doing').title;
      await first.click();
      await page.getByRole('button', { name: 'Reunião agendada', exact: true }).click();
      await page.getByRole('button', { name: `Status de ${title}: Reunião agendada` }).waitFor();
      eq((await ls(page, 'tasks')).find((t) => t.project_id === pid && t.title === title).status, 'meeting', 'status salvo');
      eq((await project()).status, 'em_andamento', 'reunião agendada conta como em andamento');
    },
    page,
  );

  await s.step(
    'Obra definida à mão fica, mesmo com as tarefas mudando; "Automático" volta a seguir as tarefas',
    async () => {
      await pickStatus('Obra');
      eq([(await project()).status, (await project()).status_manual], ['obra', true], 'obra à mão');
      await page.getByRole('button', { name: /^Status de / }).first().click();
      await page.getByRole('button', { name: 'A fazer', exact: true }).click();
      await page.waitForTimeout(300);
      eq((await project()).status, 'obra', 'as tarefas mudaram o status manual');
      await page.goto(BASE + '/projetos');
      await page.locator(`[data-project-row="${pid}"] [data-project-dot="obra"]`).waitFor();
      // Obra escolhida dentro do projeto aparece como etapa Obra na lista, com a linha colorida
      eq(await page.locator(`[data-project-row="${pid}"] [data-project-stage]`).getAttribute('data-project-stage'), 'Obra', 'etapa Obra na lista');
      eq(await page.locator(`[data-project-row="${pid}"]`).getAttribute('data-project-obra'), 'sim', 'linha de obra pelo status interno');
      await page.goto(`${BASE}/projetos/${pid}`);
      await pickStatus('Automático (pelas tarefas)');
      eq([(await project()).status, (await project()).status_manual], ['nao_iniciado', false], 'de volta ao automático');
      eq((await project()).macro_stage ?? null, null, 'etapa Obra continuou na lista');
    },
    page,
  );

  await s.step(
    'Em pausa: na lista muda o status interno e pinta a linha de cinza; no projeto aparece na lista',
    async () => {
      await page.goto(BASE + '/projetos');
      const row = page.locator(`[data-project-row="${pid}"]`);
      const name = (await project()).name;
      const picker = () => row.getByRole('button', { name: new RegExp(`^Etapa de ${name}: `) });
      await picker().click();
      const menu = page.getByRole('menu', { name: `Etapa de ${name}` });
      await menu.getByRole('menuitemradio', { name: 'Em pausa', exact: true }).click();
      await page.waitForTimeout(200);
      eq([(await project()).macro_stage, (await project()).status, (await project()).status_manual], ['Em pausa', 'pausado', true], 'em pausa salvo');
      eq(await picker().getAttribute('data-project-stage'), 'Em pausa', 'etapa na lista');
      eq(await row.getAttribute('data-project-paused'), 'sim', 'linha em pausa');
      ok(/bg-stone-100/.test(await row.getAttribute('class')), 'linha em pausa sem cinza');
      await row.locator('[data-project-dot="pausado"]').waitFor();
      // A pausa fica guardada com a etapa em que o projeto parou
      const pauses = () => project().then((p) => (p.client_waits ?? []).filter((w) => w.kind === 'pause'));
      const open = (await pauses()).filter((w) => !w.ended_at);
      eq(open.length, 1, 'pausa aberta');
      ok(open[0].phase && open[0].phase !== 'Em pausa', `etapa da pausa: ${open[0].phase}`);
      // Projeto parado há 4 dias: o quadro "Tempo parado" mostra a pausa na etapa
      const start = new Date(Date.now() - 4 * 86400000).toLocaleDateString('sv-SE');
      await patchTable(page, 'projects', 'rows.forEach((p) => { if (p.id === arg.id) p.client_waits = p.client_waits.map((w) => (w.kind === "pause" && !w.ended_at ? { ...w, started_at: arg.start } : w)); });', { id: pid, start });
      await page.goto(`${BASE}/projetos/${pid}`);
      const panel = page.locator('[data-stop-time]');
      const prow = panel.locator(`[data-stop-phase="${open[0].phase}"]`);
      eq(await prow.getAttribute('data-pause-days'), '4', 'dias em pausa na etapa');
      ok((await prow.innerText()).includes('agora'), 'pausa em andamento');
      await page.goto(BASE + '/projetos');
      // Volta ao automático: o status interno volta a seguir as tarefas
      await picker().click();
      await menu.getByRole('menuitemradio', { name: /^Automático/ }).click();
      await page.waitForTimeout(200);
      eq([(await project()).macro_stage ?? null, (await project()).status_manual], [null, false], 'saiu da pausa');
      ok((await project()).status !== 'pausado', 'continuou pausado');
      eq(await row.getAttribute('data-project-paused'), null, 'linha ainda em pausa');
      ok((await pauses()).every((w) => w.ended_at), 'pausa fechada ao sair');
      // Dentro do projeto: status "Em pausa" aparece como etapa Em pausa na lista
      await page.goto(`${BASE}/projetos/${pid}`);
      await pickStatus('Em pausa');
      eq([(await project()).status, (await project()).macro_stage], ['pausado', 'Em pausa'], 'em pausa no projeto');
      await page.goto(BASE + '/projetos');
      eq(await row.getAttribute('data-project-paused'), 'sim', 'linha em pausa pelo projeto');
      await page.goto(`${BASE}/projetos/${pid}`);
      await pickStatus('Automático (pelas tarefas)');
      eq([(await project()).status_manual, (await project()).macro_stage ?? null], [false, null], 'de volta ao automático');
    },
    page,
  );

  await s.step(
    'Pausa do cliente: na lista e no projeto, trocar o tipo da pausa e retomar',
    async () => {
      await page.goto(BASE + '/projetos');
      const row = page.locator(`[data-project-row="${pid}"]`);
      const name = (await project()).name;
      const picker = () => row.getByRole('button', { name: new RegExp(`^Etapa de ${name}: `) });
      const pauses = () => project().then((p) => (p.client_waits ?? []).filter((w) => w.kind === 'pause' || w.kind === 'client_pause'));
      await picker().click();
      await page.getByRole('menu', { name: `Etapa de ${name}` }).getByRole('menuitemradio', { name: 'Pausa do cliente', exact: true }).click();
      await page.waitForTimeout(200);
      eq([(await project()).macro_stage, (await project()).status, (await project()).status_manual], ['Pausa do cliente', 'pausado', true], 'pausa do cliente salva');
      const open = (await pauses()).filter((w) => !w.ended_at);
      eq(open.map((w) => w.kind), ['client_pause'], 'pausa aberta do cliente');
      eq(await row.getAttribute('data-project-paused'), 'sim', 'linha cinza');
      // No projeto: aviso de pausa, trocar para interna e de volta, depois retomar
      await page.goto(`${BASE}/projetos/${pid}`);
      const banner = page.locator('[data-project-pause]');
      eq(await banner.getAttribute('data-project-pause'), 'client_pause', 'aviso da pausa do cliente');
      ok((await banner.innerText()).includes('Pausado a pedido do cliente'), 'texto do aviso');
      await banner.getByRole('switch').click();
      await page.waitForFunction(() => document.querySelector('[data-project-pause]')?.getAttribute('data-project-pause') === 'pause');
      eq([(await project()).macro_stage, (await pauses()).filter((w) => !w.ended_at).map((w) => w.kind)], ['Em pausa', ['pause']], 'virou pausa interna');
      eq((await pauses()).filter((w) => !w.ended_at)[0].started_at, open[0].started_at, 'mesmo início');
      await banner.getByRole('switch').click();
      await page.waitForFunction(() => document.querySelector('[data-project-pause]')?.getAttribute('data-project-pause') === 'client_pause');
      await banner.getByRole('button', { name: 'Retomar projeto' }).click();
      await page.waitForFunction(() => !document.querySelector('[data-project-pause]'));
      ok((await project()).status !== 'pausado', 'continuou pausado');
      ok((await pauses()).every((w) => w.ended_at), 'pausa fechada');
      eq((await project()).macro_stage ?? null, null, 'etapa da lista volta ao automático');
      await page.locator('[data-stop-time] [data-client-pause-days]').first().waitFor();
    },
    page,
  );

  await s.step(
    'Finalizado na lista: vai para a aba Finalizados; escolher outra etapa volta ao automático',
    async () => {
      await page.goto(BASE + '/projetos');
      const name = (await project()).name;
      const row = page.locator(`[data-project-row="${pid}"]`);
      const picker = () => page.locator(`[data-project-row="${pid}"]`).getByRole('button', { name: new RegExp(`^Etapa de ${name}: `) });
      await picker().click();
      await page.getByRole('menu', { name: `Etapa de ${name}` }).getByRole('menuitemradio', { name: 'Finalizado', exact: true }).click();
      await page.getByText(`${name} finalizado. Está na aba Finalizados.`).waitFor();
      const p = await project();
      eq([p.status, p.status_manual, p.macro_stage, !!p.completed_at], ['concluido', true, 'Finalizado', true], 'finalizado salvo');
      eq(await row.count(), 0, 'continuou nos Ativos');
      await page.getByRole('tab', { name: /^Finalizados/ }).click();
      eq(await picker().getAttribute('data-project-stage'), 'Finalizado', 'na aba Finalizados');
      await row.locator('[data-project-dot="concluido"]').waitFor();
      // Era engano: escolher Automático devolve o status pelas tarefas
      await picker().click();
      await page.getByRole('menu', { name: `Etapa de ${name}` }).getByRole('menuitemradio', { name: /^Automático/ }).click();
      await page.waitForTimeout(200);
      const back = await project();
      eq([back.status_manual, back.macro_stage ?? null, back.completed_at ?? null], [false, null, null], 'voltou ao automático');
      ok(back.status !== 'concluido', 'continuou finalizado');
      // Os próximos passos começam na página do projeto
      await page.goto(`${BASE}/projetos/${pid}`);
    },
    page,
  );

  await s.step(
    'menu de status da última tarefa aparece inteiro e funciona',
    async () => {
      await page.setViewportSize({ width: 1440, height: 700 });
      await patchTable(page, 'tasks', "const last = rows.filter((t) => t.project_id === arg).length; let i = 0; rows.forEach((t) => { if (t.project_id === arg) t.status = ++i < last ? 'done' : 'todo'; });", pid);
      await page.reload();
      const last = page.getByRole('button', { name: /^Status de .*: A fazer$/ });
      await last.scrollIntoViewIfNeeded();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await last.click();
      const options = ['A fazer', 'Em andamento', 'Reunião agendada', 'Em revisão', 'Pausada', 'Concluída'];
      for (const o of options) {
        const b = await page.getByRole('button', { name: o, exact: true }).last().boundingBox();
        ok(b && b.y >= 0 && b.y + b.height <= 700, `opção "${o}" fora da tela (${b && Math.round(b.y)})`);
      }
      await page.getByRole('button', { name: 'Concluída', exact: true }).last().click();
      await page.waitForTimeout(300);
      ok((await ls(page, 'tasks')).filter((t) => t.project_id === pid).every((t) => t.status === 'done'), 'tarefa não concluída');
      await page.setViewportSize({ width: 1440, height: 950 });
    },
    page,
  );

  await s.step(
    'todas as tarefas concluídas: escolher Finalizado',
    async () => {
      const banner = page.getByRole('region', { name: 'Todas as tarefas concluídas' });
      await banner.waitFor();
      eq((await project()).status, 'em_andamento', 'status automático com tudo concluído');
      await banner.getByRole('button', { name: 'Finalizado' }).click();
      await banner.waitFor({ state: 'detached' });
      const p = await project();
      eq([p.status, p.status_manual, !!p.completed_at], ['concluido', true, true], 'finalizado');
      ok((await statusBox().innerText()).includes('Finalizado'), 'status no cabeçalho');
    },
    page,
  );

  await s.step(
    'renomear o projeto clicando no nome',
    async () => {
      const name = (await project()).name;
      await page.goto(`${BASE}/projetos/${pid}`);
      await page.getByRole('button', { name: `Renomear projeto ${name}` }).click();
      await page.getByLabel('Nome do projeto').fill('apto novo nome');
      await page.keyboard.press('Enter');
      await page.getByRole('button', { name: 'Renomear projeto APTO NOVO NOME' }).waitFor();
      eq((await project()).name, 'APTO NOVO NOME', 'nome salvo');
      // Esc desiste
      await page.getByRole('button', { name: 'Renomear projeto APTO NOVO NOME' }).click();
      await page.getByLabel('Nome do projeto').fill('OUTRO');
      await page.keyboard.press('Escape');
      eq((await project()).name, 'APTO NOVO NOME', 'Esc não salva');
    },
    page,
  );

  await ctx.close();
  return s;
}
