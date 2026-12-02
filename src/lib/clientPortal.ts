// Portal do cliente: o cliente abre um link secreto (sem senha) e vê os próprios projetos —
// etapas, andamento, prazo, a pasta de arquivos (OneDrive) e, se o escritório quiser, as parcelas.
// O banco devolve só os dados daquele cliente (função client_portal); aqui ficam as regras puras
// que montam a tela, iguais no Supabase e no modo demonstração.

import type { ClientWait, ProjectStatus, TaskStatus } from './types';
import { openWait, waitDays } from './clientWait';

/** O que o banco devolve para o link do cliente. */
export interface PortalData {
  office: { office_name: string; logo_url: string | null } | null;
  client: { name: string; finance: boolean };
  projects: PortalProjectRow[];
  tasks: PortalTaskRow[];
  entries: PortalEntryRow[];
}

export interface PortalProjectRow {
  id: string;
  code: string;
  name: string;
  type: string | null;
  status: ProjectStatus;
  macro_stage: string | null;
  client_waits: ClientWait[] | null;
  start_date: string;
  due_date: string | null;
  completed_at: string | null;
  site_city: string | null;
  client_files_url: string | null;
}

export interface PortalTaskRow {
  project_id: string;
  phase: string | null;
  status: TaskStatus;
  position: number;
  start_date: string | null;
  due_date: string | null;
  completed_at: string | null;
}

export interface PortalEntryRow {
  id: string;
  description: string;
  amount: number;
  due_date: string;
  paid_at: string | null;
  installment: number | null;
  installments: number | null;
  project_id: string | null;
}

export type PhaseState = 'done' | 'current' | 'next';

export interface PortalPhase {
  name: string;
  state: PhaseState;
  start: string | null;
  end: string | null;
  /** Data em que a etapa terminou (última tarefa concluída). */
  finishedAt: string | null;
}

export interface PortalProject {
  id: string;
  name: string;
  code: string;
  type: string | null;
  city: string | null;
  status: ProjectStatus;
  /** Texto do status para o cliente. */
  statusLabel: string;
  progress: number;
  phases: PortalPhase[];
  /** Etapa em que o projeto está agora (para o cliente). */
  stage: string;
  /** Projeto com o cliente analisando: etapa e há quantos dias. */
  waiting: { phase: string; days: number } | null;
  filesUrl: string | null;
  start: string;
  due: string | null;
  finished: boolean;
}

export interface PortalInstallment extends PortalEntryRow {
  state: 'pago' | 'vencida' | 'a_vencer';
}

export interface PortalFinance {
  items: PortalInstallment[];
  total: number;
  paid: number;
  open: number;
  overdue: number;
  next: PortalInstallment | null;
}

export interface PortalView {
  clientName: string;
  firstName: string;
  projects: PortalProject[];
  /** null = escritório não mostra as parcelas (ou não há nenhuma). */
  finance: PortalFinance | null;
}

const STATUS_LABEL: Record<ProjectStatus, string> = {
  nao_iniciado: 'Vai começar',
  em_andamento: 'Em andamento',
  obra: 'Em obra',
  pausado: 'Pausado',
  concluido: 'Finalizado',
  cancelado: 'Cancelado',
};

/** Etapas que o escritório escolhe à mão na lista e o que o cliente lê. */
const SPECIAL_STAGE: Record<string, string> = {
  'Reunião com cliente': 'Reunião com você',
  'Aguardando retorno cliente': 'Aguardando seu retorno',
  Obra: 'Obra',
};

const day = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : null);
const minDate = (xs: Array<string | null>) => xs.filter(Boolean).sort()[0] ?? null;
const maxDate = (xs: Array<string | null>) => xs.filter(Boolean).sort().reverse()[0] ?? null;

/** Etapas de um projeto na ordem do cronograma, com o estado de cada uma. */
export function portalPhases(tasks: PortalTaskRow[], status: ProjectStatus): PortalPhase[] {
  const ordered = [...tasks].sort((a, b) => a.position - b.position);
  const names: string[] = [];
  for (const t of ordered) {
    const p = t.phase || 'Geral';
    if (!names.includes(p)) names.push(p);
  }
  const allDone = status === 'concluido';
  let currentFound = false;
  return names.map((name) => {
    const list = ordered.filter((t) => (t.phase || 'Geral') === name);
    const done = allDone || list.every((t) => t.status === 'done');
    let state: PhaseState = 'next';
    if (done) state = 'done';
    else if (!currentFound) {
      state = 'current';
      currentFound = true;
    }
    return {
      name,
      state,
      start: minDate(list.map((t) => t.start_date)),
      end: maxDate(list.map((t) => t.due_date)),
      finishedAt: done ? day(maxDate(list.map((t) => t.completed_at))) : null,
    };
  });
}

function stageLabel(p: PortalProjectRow, phases: PortalPhase[]): string {
  if (p.status === 'concluido') return 'Projeto finalizado';
  if (p.status === 'obra') return 'Obra';
  const manual = p.macro_stage?.trim();
  const current = phases.find((x) => x.state === 'current');
  // Aguardando retorno: o aviso já diz; a etapa atual continua sendo a etapa em análise
  if (manual === 'Aguardando retorno cliente') {
    const w = openWait(p.client_waits);
    return w?.phase || current?.name || SPECIAL_STAGE[manual];
  }
  if (manual) return SPECIAL_STAGE[manual] ?? manual;
  if (current) return current.name;
  if (phases.length) return 'Etapas concluídas';
  return p.status === 'nao_iniciado' ? 'Vai começar' : 'Em preparação';
}

/** Monta a tela do portal a partir do que o banco devolveu. */
export function portalView(data: PortalData, today: string): PortalView {
  const tasksBy: Record<string, PortalTaskRow[]> = {};
  for (const t of data.tasks) (tasksBy[t.project_id] ||= []).push(t);
  const order: Record<ProjectStatus, number> = { em_andamento: 0, obra: 0, nao_iniciado: 1, pausado: 2, concluido: 3, cancelado: 4 };

  const projects = data.projects
    .filter((p) => p.status !== 'cancelado')
    .map<PortalProject>((p) => {
      const tasks = tasksBy[p.id] ?? [];
      const phases = portalPhases(tasks, p.status);
      const finished = p.status === 'concluido';
      const progress = finished ? 100 : tasks.length ? Math.round((tasks.filter((t) => t.status === 'done').length / tasks.length) * 100) : 0;
      const w = openWait(p.client_waits);
      return {
        id: p.id,
        name: p.name,
        code: p.code,
        type: p.type,
        city: p.site_city,
        status: p.status,
        statusLabel: STATUS_LABEL[p.status],
        progress,
        phases,
        stage: stageLabel(p, phases),
        waiting: w && !finished ? { phase: w.phase, days: waitDays(w, today) } : null,
        filesUrl: cleanUrl(p.client_files_url),
        start: p.start_date,
        due: p.due_date,
        finished,
      };
    })
    .sort((a, b) => order[a.status] - order[b.status] || b.start.localeCompare(a.start));

  const finance = data.client.finance && data.entries.length ? portalFinance(data.entries, today) : null;
  const clientName = data.client.name.trim();
  return { clientName, firstName: clientName.split(/\s+/)[0] ?? clientName, projects, finance };
}

/** Parcelas do cliente: pagas, vencidas e a vencer, com os totais. */
export function portalFinance(entries: PortalEntryRow[], today: string): PortalFinance {
  const items = [...entries]
    .sort((a, b) => a.due_date.localeCompare(b.due_date) || (a.installment ?? 0) - (b.installment ?? 0))
    .map<PortalInstallment>((e) => ({ ...e, amount: Number(e.amount) || 0, state: e.paid_at ? 'pago' : e.due_date < today ? 'vencida' : 'a_vencer' }));
  const sum = (xs: PortalInstallment[]) => Math.round(xs.reduce((a, x) => a + x.amount, 0) * 100) / 100;
  const paid = items.filter((x) => x.state === 'pago');
  const overdue = items.filter((x) => x.state === 'vencida');
  const open = items.filter((x) => x.state !== 'pago');
  return { items, total: sum(items), paid: sum(paid), open: sum(open), overdue: sum(overdue), next: open[0] ?? null };
}

/** Endereço com https:// (o escritório pode colar sem). Vazio = null. */
export function cleanUrl(url: string | null | undefined): string | null {
  const u = url?.trim();
  if (!u) return null;
  return /^https?:\/\//i.test(u) ? u : `https://${u}`;
}

/** É um link do OneDrive / SharePoint? (só para avisar; outros links também funcionam) */
export const isOneDriveUrl = (url: string) => /(^|\.|\/\/)(1drv\.ms|onedrive\.live\.com|onedrive\.com|sharepoint\.com)(\/|$|:)/i.test(url);

/** Novo código secreto do link (32 letras e números, ~187 bits). */
export function newPortalToken(): string {
  const abc = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => abc[b % abc.length]).join('');
}

/** Endereço do portal para mandar ao cliente. */
export const portalUrl = (token: string, origin: string) => `${origin.replace(/\/+$/, '')}/portal/${token}`;
