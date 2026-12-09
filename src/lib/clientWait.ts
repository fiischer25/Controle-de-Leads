// Tempo parado do projeto: cada vez que o projeto fica com o cliente analisando ("Aguardando
// retorno cliente") ou em pausa, guarda o período (início, fim) e a etapa. Mostra há quantos dias
// está com o cliente e quanto tempo cada etapa ficou parada. Os dois tipos ficam no mesmo campo
// (projects.client_waits): os períodos de pausa têm kind = 'pause'. Funções puras.

import type { ClientWait } from './types';
import { diffDays } from './utils';

/** Etapa da lista de projetos: o projeto está com o cliente, analisando. */
export const CLIENT_WAIT_STAGE = 'Aguardando retorno cliente';

export type StopKind = 'client' | 'pause';
const kindOf = (w: ClientWait): StopKind => (w.kind === 'pause' ? 'pause' : 'client');
const only = (waits: ClientWait[] | null | undefined, kind: StopKind) => (waits ?? []).filter((w) => kindOf(w) === kind);

/** Período em aberto (o cliente ainda está analisando; com 'pause', a pausa em andamento). */
export function openWait(waits: ClientWait[] | null | undefined, kind: StopKind = 'client'): ClientWait | null {
  return [...only(waits, kind)].reverse().find((w) => !w.ended_at) ?? null;
}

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

/** O projeto entrou em pausa na etapa. */
export function startPause(waits: ClientWait[] | null | undefined, phase: string, today: string): ClientWait[] {
  return [...endWaits(waits, today, 'pause'), { phase, started_at: today, ended_at: null, kind: 'pause' }];
}

/**
 * Mudança de status do projeto: entrar em "pausado" abre um período de pausa na etapa atual; sair
 * dele fecha. null = nada muda.
 */
export function pauseTransition(
  waits: ClientWait[] | null | undefined,
  to: string,
  phase: string,
  today: string,
): ClientWait[] | null {
  const open = openWait(waits, 'pause');
  if (to === 'pausado' && !open) return startPause(waits, phase, today);
  if (to !== 'pausado' && open) return endWaits(waits, today, 'pause');
  return null;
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

/** Tempo com o cliente por etapa (com 'pause', o tempo em pausa). */
export function waitsByPhase(waits: ClientWait[] | null | undefined, today: string, kind: StopKind = 'client'): Record<string, PhaseWait> {
  const out: Record<string, PhaseWait> = {};
  for (const w of only(waits, kind)) {
    const p = (out[w.phase] ||= { days: 0, times: 0, open: false, openDays: 0 });
    const d = waitDays(w, today);
    p.days += d;
    p.times += 1;
    if (!w.ended_at) {
      p.open = true;
      p.openDays = d;
    }
  }
  return out;
}

/** Total de dias com o cliente no projeto (com 'pause', em pausa). */
export const totalWaitDays = (waits: ClientWait[] | null | undefined, today: string, kind: StopKind = 'client') =>
  only(waits, kind).reduce((a, w) => a + waitDays(w, today), 0);

export interface StopRow {
  phase: string;
  client: PhaseWait | null;
  pause: PhaseWait | null;
  /** Dias parados na etapa (cliente + pausa). */
  days: number;
}

export interface StopSummary {
  rows: StopRow[];
  clientDays: number;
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
  const pause = waitsByPhase(waits, today, 'pause');
  const names = [...phases.filter((p) => client[p] || pause[p]), ...[...new Set((waits ?? []).map((w) => w.phase))].filter((p) => !phases.includes(p))];
  const rows = names.map((phase) => {
    const c = client[phase] ?? null;
    const pa = pause[phase] ?? null;
    return { phase, client: c, pause: pa, days: (c?.days ?? 0) + (pa?.days ?? 0) };
  });
  const clientDays = totalWaitDays(waits, today, 'client');
  const pauseDays = totalWaitDays(waits, today, 'pause');
  const end = project?.completed_at ? project.completed_at.slice(0, 10) : today;
  const projectDays = project?.start_date ? Math.max(0, diffDays(project.start_date, end)) : 0;
  return {
    rows,
    clientDays,
    pauseDays,
    days: clientDays + pauseDays,
    projectDays,
    share: projectDays > 0 ? Math.min(1, (clientDays + pauseDays) / projectDays) : null,
  };
}

/** "desde hoje", "há 1 dia", "há 12 dias". */
export const sinceLabel = (days: number) => (days <= 0 ? 'desde hoje' : `há ${days} ${days === 1 ? 'dia' : 'dias'}`);

/** "menos de 1 dia", "1 dia", "12 dias". */
export const daysLabel = (days: number) => (days <= 0 ? 'menos de 1 dia' : `${days} ${days === 1 ? 'dia' : 'dias'}`);
