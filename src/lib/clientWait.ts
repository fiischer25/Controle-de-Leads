// Tempo parado do projeto: cada vez que o projeto fica com o cliente analisando ("Aguardando
// retorno cliente") ou em pausa, guarda o período (início, fim) e a etapa. Mostra há quantos dias
// está com o cliente e quanto tempo cada etapa ficou parada. Tudo fica no mesmo campo
// (projects.client_waits): pausa interna tem kind = 'pause' e pausa a pedido do cliente,
// kind = 'client_pause'. Funções puras.

import type { ClientWait } from './types';
import { diffDays } from './utils';

/**
 * Etapa da lista de projetos: o projeto está com o cliente, analisando. É só a marcação na lista:
 * quem conta os dias é a tarefa com status "Aguardando cliente" (na etapa dela).
 */
export const CLIENT_WAIT_STAGE = 'Aguardando retorno cliente';

/** Etapa da lista de projetos: aguardando aprovação da prefeitura (só a marcação; quem conta é a tarefa). */
export const CITY_WAIT_STAGE = 'Aguardando prefeitura';

/** Etapa da lista: pausa a pedido do cliente (status interno "pausado"; aparece para ele). */
export const CLIENT_PAUSE_STAGE = 'Pausa do cliente';

export type StopKind = 'client' | 'pause' | 'client_pause' | 'city';
export type PauseKind = 'pause' | 'client_pause';
const kindOf = (w: ClientWait): StopKind => w.kind ?? 'client';
const only = (waits: ClientWait[] | null | undefined, kind: StopKind) => (waits ?? []).filter((w) => kindOf(w) === kind);

/** Período em aberto (o cliente ainda está analisando; com 'pause', a pausa em andamento). */
export function openWait(waits: ClientWait[] | null | undefined, kind: StopKind = 'client'): ClientWait | null {
  return [...only(waits, kind)].reverse().find((w) => !w.ended_at) ?? null;
}

/** Períodos em aberto com o cliente (ou, com 'city', na prefeitura), mais antigos primeiro. */
export const openWaits = (waits: ClientWait[] | null | undefined, kind: 'client' | 'city' = 'client'): ClientWait[] =>
  only(waits, kind).filter((w) => !w.ended_at).sort((a, b) => a.started_at.localeCompare(b.started_at));

/** Status de tarefa que contam tempo de espera, e o tipo de cada um. */
export const WAIT_STATUSES: Record<string, 'client' | 'city'> = { waiting: 'client', city: 'city' };

/**
 * A tarefa mudou de status: entrar em "Aguardando cliente" ou "Aguardando prefeitura" abre um
 * período na etapa dela; sair fecha (trocar de um para o outro fecha um e abre o outro).
 * null = nada muda.
 */
export function taskWaitTransition(
  waits: ClientWait[] | null | undefined,
  task: { id: string; phase: string | null },
  to: string,
  today: string,
): ClientWait[] | null {
  const want = WAIT_STATUSES[to] ?? null;
  const open = (waits ?? []).find((w) => w.task_id === task.id && !w.ended_at && (kindOf(w) === 'client' || kindOf(w) === 'city'));
  if (open && kindOf(open) === want) return null;
  let next = waits ?? [];
  if (open) next = next.map((w) => (w === open ? { ...w, ended_at: today < w.started_at ? w.started_at : today } : w));
  if (want) next = [...next, { phase: task.phase || 'Geral', started_at: today, ended_at: null, task_id: task.id, ...(want === 'city' ? { kind: 'city' as const } : {}) }];
  return open || want ? next : null;
}

/** Fecha os períodos antigos com o cliente que não são de uma tarefa (marcados pela lista). */
export const endListWaits = (waits: ClientWait[] | null | undefined, today: string): ClientWait[] =>
  (waits ?? []).map((w) => (w.ended_at || w.task_id || kindOf(w) !== 'client' ? w : { ...w, ended_at: today < w.started_at ? w.started_at : today }));

/** Dias corridos do período (até hoje, se ainda em aberto). */
export function waitDays(w: Pick<ClientWait, 'started_at' | 'ended_at'>, today: string): number {
  return Math.max(0, diffDays(w.started_at, w.ended_at ?? today));
}

/** Começa um período de espera na etapa (fecha antes um que tenha ficado aberto). */
export function startWait(waits: ClientWait[] | null | undefined, phase: string, today: string): ClientWait[] {
  return [...endWaits(waits, today), { phase, started_at: today, ended_at: null }];
}

/** O cliente retornou: fecha o período em aberto (com 'pause', fecha a pausa). */
export function endWaits(waits: ClientWait[] | null | undefined, today: string, kind: StopKind = 'client'): ClientWait[] {
  return (waits ?? []).map((w) => (w.ended_at || kindOf(w) !== kind ? w : { ...w, ended_at: today < w.started_at ? w.started_at : today }));
}

/** Pausa em andamento (interna ou do cliente). */
export const openPause = (waits: ClientWait[] | null | undefined): ClientWait | null =>
  openWait(waits, 'client_pause') ?? openWait(waits, 'pause');

/** Fecha as pausas em aberto (dos dois tipos). */
const endPauses = (waits: ClientWait[] | null | undefined, today: string) => endWaits(endWaits(waits, today, 'pause'), today, 'client_pause');

/** O projeto entrou em pausa na etapa (fecha antes uma pausa que tenha ficado aberta). */
export function startPause(waits: ClientWait[] | null | undefined, phase: string, today: string, kind: PauseKind = 'pause'): ClientWait[] {
  return [...endPauses(waits, today), { phase, started_at: today, ended_at: null, kind }];
}

/**
 * Mudança de status do projeto: entrar em "pausado" abre um período de pausa na etapa atual (do
 * tipo pedido); sair dele fecha. Trocar o tipo com o projeto já pausado mantém o início da pausa.
 * null = nada muda.
 */
export function pauseTransition(
  waits: ClientWait[] | null | undefined,
  to: string,
  phase: string,
  today: string,
  kind: PauseKind = 'pause',
): ClientWait[] | null {
  const open = openPause(waits);
  if (to === 'pausado') {
    if (!open) return startPause(waits, phase, today, kind);
    return (open.kind ?? 'pause') === kind ? null : setPauseKind(waits, kind);
  }
  return open ? endPauses(waits, today) : null;
}

/** Muda o tipo da pausa em andamento (ex.: era interna, foi a pedido do cliente), desde o início dela. */
export function setPauseKind(waits: ClientWait[] | null | undefined, kind: PauseKind): ClientWait[] {
  const open = openPause(waits);
  return (waits ?? []).map((w) => (w === open ? { ...w, kind } : w));
}

export interface PhaseWait {
  /** Dias com o cliente nesta etapa (somando todas as vezes). */
  days: number;
  /** Quantas vezes a etapa ficou com o cliente. */
  times: number;
  /** Ainda está com o cliente? */
  open: boolean;
  /** Dias do período em aberto. */
  openDays: number;
}

/**
 * Junta os períodos que se sobrepõem (ex.: duas tarefas da mesma etapa com o cliente ao mesmo
 * tempo contam os dias uma vez só).
 */
function merged(list: ClientWait[], today: string): Array<{ start: string; end: string; open: boolean }> {
  const spans = list
    .map((w) => ({ start: w.started_at, end: w.ended_at ?? today, open: !w.ended_at }))
    .sort((a, b) => a.start.localeCompare(b.start));
  const out: Array<{ start: string; end: string; open: boolean }> = [];
  for (const s of spans) {
    const last = out[out.length - 1];
    if (last && s.start <= last.end) {
      if (s.end > last.end) last.end = s.end;
      last.open ||= s.open;
    } else out.push({ ...s });
  }
  return out;
}

/** Tempo com o cliente por etapa (com 'pause', o tempo em pausa). */
export function waitsByPhase(waits: ClientWait[] | null | undefined, today: string, kind: StopKind = 'client'): Record<string, PhaseWait> {
  const by: Record<string, ClientWait[]> = {};
  for (const w of only(waits, kind)) (by[w.phase] ||= []).push(w);
  const out: Record<string, PhaseWait> = {};
  for (const [phase, list] of Object.entries(by)) {
    const spans = merged(list, today);
    const days = (x: { start: string; end: string }) => Math.max(0, diffDays(x.start, x.end));
    const open = spans.find((x) => x.open);
    out[phase] = { days: spans.reduce((a, x) => a + days(x), 0), times: spans.length, open: !!open, openDays: open ? days(open) : 0 };
  }
  return out;
}

/** Total de dias com o cliente no projeto (com 'pause', em pausa), somando as etapas. */
export const totalWaitDays = (waits: ClientWait[] | null | undefined, today: string, kind: StopKind = 'client') =>
  Object.values(waitsByPhase(waits, today, kind)).reduce((a, p) => a + p.days, 0);

export interface StopRow {
  phase: string;
  /** Com o cliente analisando. */
  client: PhaseWait | null;
  /** Aguardando a prefeitura. */
  city: PhaseWait | null;
  /** Pausa a pedido do cliente. */
  clientPause: PhaseWait | null;
  /** Pausa interna. */
  pause: PhaseWait | null;
  /** Dias parados na etapa (todos os tipos). */
  days: number;
}

export interface StopSummary {
  rows: StopRow[];
  clientDays: number;
  cityDays: number;
  clientPauseDays: number;
  pauseDays: number;
  days: number;
  /** Dias corridos do projeto (do início até hoje ou até a conclusão). */
  projectDays: number;
  /** Parte do tempo do projeto parada (0 a 1; null sem início). */
  share: number | null;
}

/**
 * Tempo parado por etapa: com o cliente e em pausa, na ordem das etapas do projeto (as que não
 * estão mais nas tarefas vão no fim), com os totais e a parte do tempo do projeto.
 */
export function stopSummary(
  waits: ClientWait[] | null | undefined,
  today: string,
  phases: string[] = [],
  project?: { start_date?: string | null; completed_at?: string | null },
): StopSummary {
  const client = waitsByPhase(waits, today, 'client');
  const city = waitsByPhase(waits, today, 'city');
  const clientPause = waitsByPhase(waits, today, 'client_pause');
  const pause = waitsByPhase(waits, today, 'pause');
  const names = [
    ...phases.filter((p) => client[p] || city[p] || clientPause[p] || pause[p]),
    ...[...new Set((waits ?? []).map((w) => w.phase))].filter((p) => !phases.includes(p)),
  ];
  const rows = names.map((phase) => {
    const c = client[phase] ?? null;
    const ci = city[phase] ?? null;
    const cp = clientPause[phase] ?? null;
    const pa = pause[phase] ?? null;
    return { phase, client: c, city: ci, clientPause: cp, pause: pa, days: (c?.days ?? 0) + (ci?.days ?? 0) + (cp?.days ?? 0) + (pa?.days ?? 0) };
  });
  const clientDays = totalWaitDays(waits, today, 'client');
  const cityDays = totalWaitDays(waits, today, 'city');
  const clientPauseDays = totalWaitDays(waits, today, 'client_pause');
  const pauseDays = totalWaitDays(waits, today, 'pause');
  const end = project?.completed_at ? project.completed_at.slice(0, 10) : today;
  const projectDays = project?.start_date ? Math.max(0, diffDays(project.start_date, end)) : 0;
  const days = clientDays + cityDays + clientPauseDays + pauseDays;
  return { rows, clientDays, cityDays, clientPauseDays, pauseDays, days, projectDays, share: projectDays > 0 ? Math.min(1, days / projectDays) : null };
}

/** "desde hoje", "há 1 dia", "há 12 dias". */
export const sinceLabel = (days: number) => (days <= 0 ? 'desde hoje' : `há ${days} ${days === 1 ? 'dia' : 'dias'}`);

/** "menos de 1 dia", "1 dia", "12 dias". */
export const daysLabel = (days: number) => (days <= 0 ? 'menos de 1 dia' : `${days} ${days === 1 ? 'dia' : 'dias'}`);
