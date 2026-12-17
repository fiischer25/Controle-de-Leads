// Portal do cliente: o cliente abre um link secreto (sem senha) e vê os próprios projetos —
// etapas, andamento, prazo, a pasta de arquivos (OneDrive) e, se o escritório quiser, as parcelas.
// O banco devolve só os dados daquele cliente (função client_portal); aqui ficam as regras puras
// que montam a tela, iguais no Supabase e no modo demonstração.

import type { ClientWait, ProjectStatus, TaskStatus } from './types';
import { openWait, waitDays, waitsByPhase } from './clientWait';
import { diffDays } from './utils';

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
  /** Atas visíveis para o cliente, mais recentes primeiro (migração 20261028; antes, ausente). */
  minutes?: PortalMinute[] | null;
  /** Documentos do projeto (Informações → Documentos; migração 20261029; antes, ausente). */
  documents?: PortalDocument[] | null;
}

export interface PortalDocument {
  id: string;
  name: string;
  /** Caminho no armazenamento de arquivos (bucket task-files). */
  path: string;
  size: number | null;
  type: string | null;
  uploaded_at: string | null;
}

export interface PortalMinute {
  id: string;
  date: string;
  title: string;
  participants: string | null;
  topics: string | null;
  decisions: string | null;
  next_steps: string | null;
  file_url: string | null;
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
  /** Dias corridos do início ao fim previstos (null sem as duas datas). */
  days: number | null;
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
  /**
   * Tempo com o cliente analisando ou aguardando a resposta dele, por etapa (na ordem das etapas),
   * e o total. As pausas do projeto não entram (ficam só no sistema).
   */
  analysis: {
    rows: Array<{
      phase: string;
      /** Dias com o cliente analisando. */
      days: number;
      times: number;
      open: boolean;
      /** Dias pausados a pedido do cliente. */
      pauseDays: number;
      pauseOpen: boolean;
    }>;
    /** Análise + pausas a pedido do cliente. */
    total: number;
    analysisDays: number;
    pauseDays: number;
  };
  /** Tempo aguardando a prefeitura, por etapa (tarefas "Aguardando prefeitura"), e o total. */
  cityWait: { rows: Array<{ phase: string; days: number; times: number; open: boolean }>; total: number };
  /** Pausado agora a pedido do cliente: etapa e há quantos dias. */
  clientPause: { phase: string; days: number } | null;
  filesUrl: string | null;
  start: string;
  due: string | null;
  finished: boolean;
  /** Dias até a entrega prevista (negativo = passou; null = sem data ou finalizado). */
  daysLeft: number | null;
  minutes: PortalMinute[];
  /** Documentos, mais recentes primeiro. */
  documents: PortalDocument[];
  schedule: PortalSchedule | null;
}

export interface ScheduleRow {
  name: string;
  state: PhaseState;
  start: string | null;
  end: string | null;
  days: number | null;
  /** Posição e largura da barra no período do cronograma (0 a 100). null = sem datas. */
  left: number | null;
  width: number | null;
}

export interface PortalSchedule {
  start: string;
  end: string;
  rows: ScheduleRow[];
  /** Início de cada mês no período (0 a 100) e o nome curto ("out", "jan 27"). */
  months: Array<{ key: string; label: string; left: number }>;
  /** Hoje no período (0 a 100); null = fora do período. */
  today: number | null;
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
  pausado: 'Em pausa',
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
      days: null as number | null,
    };
  }).map((ph) => {
    const start = ph.start ?? ph.end;
    const end = ph.end ?? ph.start;
    return { ...ph, days: start && end && end >= start ? diffDays(start, end) + 1 : null };
  });
}

function stageLabel(p: PortalProjectRow, phases: PortalPhase[]): string {
  if (p.status === 'concluido') return 'Projeto finalizado';
  if (p.status === 'obra') return 'Obra';
  if (p.status === 'pausado') return openWait(p.client_waits, 'client_pause') ? 'Pausado a seu pedido' : 'Em pausa';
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
        analysis: clientAnalysis(p.client_waits, phases.map((x) => x.name), today),
        cityWait: cityAnalysis(p.client_waits, phases.map((x) => x.name), today),
        clientPause: (() => {
          const cp = !finished ? openWait(p.client_waits, 'client_pause') : null;
          return cp ? { phase: cp.phase, days: waitDays(cp, today) } : null;
        })(),
        filesUrl: cleanUrl(p.client_files_url),
        start: p.start_date,
        due: p.due_date,
        finished,
        daysLeft: !finished && p.due_date ? diffDays(today, p.due_date) : null,
        minutes: [...(p.minutes ?? [])].map((m) => ({ ...m, file_url: cleanUrl(m.file_url) })).sort((a, b) => b.date.localeCompare(a.date)),
        documents: [...(p.documents ?? [])]
          .filter((d) => d.path)
          .sort((a, b) => (b.uploaded_at ?? '').localeCompare(a.uploaded_at ?? '')),
        schedule: portalSchedule(phases, today, p.start_date, finished ? null : p.due_date),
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

const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/**
 * Cronograma do cliente: barras das etapas (início e fim) no período do projeto, os meses e a
 * linha de hoje. Posições em % do período, para caber em qualquer largura de tela.
 */
export function portalSchedule(phases: PortalPhase[], today: string, projectStart?: string | null, projectDue?: string | null): PortalSchedule | null {
  const dated = phases.filter((p) => p.start || p.end);
  if (!dated.length) return null;
  const starts = dated.map((p) => (p.start ?? p.end)!);
  const ends = dated.map((p) => (p.end ?? p.start)!);
  const start = [...starts, ...(projectStart ? [projectStart] : [])].sort()[0];
  const end = [...ends, ...(projectDue ? [projectDue] : [])].sort().reverse()[0];
  const total = diffDays(start, end) + 1;
  const pos = (d: string) => Math.min(100, Math.max(0, (diffDays(start, d) / total) * 100));
  const round = (n: number) => Math.round(n * 100) / 100;

  const rows: ScheduleRow[] = phases.map((p) => {
    const a = p.start ?? p.end;
    const b = p.end ?? p.start;
    if (!a || !b) return { name: p.name, state: p.state, start: null, end: null, days: null, left: null, width: null };
    const [s0, e0] = a <= b ? [a, b] : [b, a];
    const left = pos(s0);
    const width = Math.max(1.2, ((diffDays(s0, e0) + 1) / total) * 100);
    return { name: p.name, state: p.state, start: s0, end: e0, days: diffDays(s0, e0) + 1, left: round(Math.min(left, 100 - width)), width: round(width) };
  });

  const months: PortalSchedule['months'] = [];
  const [y0, m0] = start.split('-').map(Number);
  const span = diffDays(start, end);
  const step = span > 540 ? 3 : span > 300 ? 2 : 1;
  for (let i = 0; ; i++) {
    const y = y0 + Math.floor((m0 - 1 + i) / 12);
    const m = ((m0 - 1 + i) % 12) + 1;
    const key = `${y}-${String(m).padStart(2, '0')}`;
    const first = `${key}-01`;
    if (first > end) break;
    if (i % step) continue;
    const label = i === 0 || m === 1 ? `${MONTHS_SHORT[m - 1]} ${String(y).slice(2)}` : MONTHS_SHORT[m - 1];
    months.push({ key, label, left: round(first < start ? 0 : pos(first)) });
  }

  const t = today >= start && today <= end ? round(((diffDays(start, today) + 0.5) / total) * 100) : null;
  return { start, end, rows, months, today: t };
}

/** Próximas etapas para o cliente: a atual e as seguintes (até n). */
export const upcomingPhases = (phases: PortalPhase[], n = 3) => phases.filter((p) => p.state !== 'done').slice(0, n);

/** "PDF", "Imagem", "Planilha"… pelo tipo ou pela extensão do arquivo. */
export function documentKind(d: Pick<PortalDocument, 'name' | 'type'>): string {
  const ext = d.name.includes('.') ? (d.name.split('.').pop() ?? '').toLowerCase() : '';
  if (d.type === 'application/pdf' || ext === 'pdf') return 'PDF';
  if (d.type?.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) return 'Imagem';
  if (['xls', 'xlsx', 'csv'].includes(ext)) return 'Planilha';
  if (['doc', 'docx'].includes(ext)) return 'Documento';
  if (ext === 'dwg') return 'DWG';
  return ext ? ext.toUpperCase() : 'Arquivo';
}

/**
 * Tempo do cliente por etapa, na ordem das etapas (as que saíram das tarefas vão no fim): dias
 * analisando e dias pausados a pedido dele. A pausa interna do escritório não entra.
 */
export function clientAnalysis(waits: ClientWait[] | null | undefined, phases: string[], today: string): PortalProject['analysis'] {
  const by = waitsByPhase(waits, today, 'client');
  const pause = waitsByPhase(waits, today, 'client_pause');
  const all = [...new Set([...Object.keys(by), ...Object.keys(pause)])];
  const names = [...phases.filter((p) => all.includes(p)), ...all.filter((p) => !phases.includes(p))];
  const rows = names.map((phase) => ({
    phase,
    days: by[phase]?.days ?? 0,
    times: by[phase]?.times ?? 0,
    open: !!by[phase]?.open,
    pauseDays: pause[phase]?.days ?? 0,
    pauseOpen: !!pause[phase]?.open,
  }));
  const analysisDays = rows.reduce((a, r) => a + r.days, 0);
  const pauseDays = rows.reduce((a, r) => a + r.pauseDays, 0);
  return { rows, total: analysisDays + pauseDays, analysisDays, pauseDays };
}

/** Tempo aguardando a prefeitura por etapa, na ordem das etapas. */
export function cityAnalysis(waits: ClientWait[] | null | undefined, phases: string[], today: string): PortalProject['cityWait'] {
  const by = waitsByPhase(waits, today, 'city');
  const names = [...phases.filter((p) => by[p]), ...Object.keys(by).filter((p) => !phases.includes(p))];
  const rows = names.map((phase) => ({ phase, days: by[phase].days, times: by[phase].times, open: by[phase].open }));
  return { rows, total: rows.reduce((a, r) => a + r.days, 0) };
}
