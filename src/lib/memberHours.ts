// Horas de cada pessoa da equipe: o mês (total, dias, por projeto e por tarefa) e a comparação de
// tarefas iguais (mesmo nome em projetos diferentes, ex.: "Levantamento cadastral"), para ver se o
// tempo gasto é parecido de um projeto para outro e em relação ao resto da equipe. Funções puras.

import type { Project, Task, TimeEntry } from './types';

/** Minutos do registro (o cronômetro ainda rodando conta até agora). */
const minutesOf = (e: TimeEntry, now: number) => (e.ended_at ? e.minutes : Math.max(0, (now - new Date(e.started_at).getTime()) / 60000));

/** Dia (AAAA-MM-DD, horário local) em que o registro começou. */
export const entryDay = (e: Pick<TimeEntry, 'started_at'>) => {
  const d = new Date(e.started_at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** "AAAA-MM" do mês anterior. */
export function prevMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

export interface TaskHours {
  task: Task;
  project: Project | null;
  /** Minutos da pessoa nesta tarefa no mês. */
  minutes: number;
  /** Minutos da pessoa nesta tarefa desde o começo. */
  total: number;
  /** Minutos de toda a equipe nesta tarefa desde o começo. */
  teamTotal: number;
  /** Horas estimadas da tarefa, em minutos (null = sem estimativa). */
  estimated: number | null;
  /** Dias do mês com registro nesta tarefa. */
  days: number;
}

export interface MemberMonth {
  month: string;
  minutes: number;
  prevMinutes: number;
  /** Dias com algum registro no mês. */
  days: number;
  avgPerDay: number;
  tasks: TaskHours[];
  projects: Array<{ project: Project | null; minutes: number }>;
  /** Horas por dia do mês (para o gráfico). */
  byDay: Array<{ day: string; minutes: number }>;
}

interface Input {
  entries: TimeEntry[];
  tasks: Task[];
  projects: Project[];
  userId: string;
  now?: number;
}

/** Horas da pessoa no mês: total, dias, por projeto e por tarefa (mais horas primeiro). */
export function memberMonth({ entries, tasks, projects, userId, month, now = Date.now() }: Input & { month: string }): MemberMonth {
  const taskBy = new Map(tasks.map((t) => [t.id, t]));
  const projectBy = new Map(projects.map((p) => [p.id, p]));
  const mine = entries.filter((e) => e.user_id === userId);
  const inMonth = mine.filter((e) => entryDay(e).slice(0, 7) === month);
  const prev = prevMonth(month);

  const byTask = new Map<string, { minutes: number; days: Set<string> }>();
  const byProject = new Map<string, number>();
  const byDay = new Map<string, number>();
  let minutes = 0;
  for (const e of inMonth) {
    const m = minutesOf(e, now);
    minutes += m;
    const day = entryDay(e);
    byDay.set(day, (byDay.get(day) ?? 0) + m);
    const t = byTask.get(e.task_id) ?? { minutes: 0, days: new Set<string>() };
    t.minutes += m;
    t.days.add(day);
    byTask.set(e.task_id, t);
    const pid = taskBy.get(e.task_id)?.project_id ?? '';
    byProject.set(pid, (byProject.get(pid) ?? 0) + m);
  }

  const totalBy = (taskId: string, onlyMine: boolean) =>
    entries.filter((e) => e.task_id === taskId && (!onlyMine || e.user_id === userId)).reduce((a, e) => a + minutesOf(e, now), 0);

  const taskRows: TaskHours[] = [...byTask.entries()]
    .map(([taskId, v]) => {
      const task = taskBy.get(taskId);
      if (!task) return null;
      return {
        task,
        project: task.project_id ? (projectBy.get(task.project_id) ?? null) : null,
        minutes: v.minutes,
        total: totalBy(taskId, true),
        teamTotal: totalBy(taskId, false),
        estimated: task.estimated_hours ? task.estimated_hours * 60 : null,
        days: v.days.size,
      };
    })
    .filter((x): x is TaskHours => !!x)
    .sort((a, b) => b.minutes - a.minutes);

  const days = byDay.size;
  return {
    month,
    minutes,
    prevMinutes: mine.filter((e) => entryDay(e).slice(0, 7) === prev).reduce((a, e) => a + minutesOf(e, now), 0),
    days,
    avgPerDay: days ? minutes / days : 0,
    tasks: taskRows,
    projects: [...byProject.entries()]
      .map(([pid, m]) => ({ project: projectBy.get(pid) ?? null, minutes: m }))
      .sort((a, b) => b.minutes - a.minutes),
    byDay: [...byDay.entries()].map(([day, m]) => ({ day, minutes: m })).sort((a, b) => a.day.localeCompare(b.day)),
  };
}

/** Nome da tarefa para agrupar tarefas iguais: sem acentos, maiúsculas e espaços extras. */
export const taskKey = (title: string) =>
  title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

export interface Occurrence {
  task: Task;
  project: Project | null;
  userId: string;
  /** Minutos desta pessoa nesta tarefa. */
  minutes: number;
  done: boolean;
  /** Outras pessoas que também registraram horas nesta mesma tarefa (tarefa dividida). */
  sharedWith: string[];
}

export interface SameTaskGroup {
  key: string;
  title: string;
  /** Vezes que a pessoa fez esta tarefa (uma por projeto), mais recentes primeiro. */
  mine: Occurrence[];
  /** A mesma tarefa feita por outras pessoas, em projetos em que a pessoa não trabalhou nela. */
  others: Occurrence[];
  /** Média da pessoa por tarefa (minutos). */
  myAvg: number;
  /** Média das outras pessoas (null = ninguém mais fez). */
  teamAvg: number | null;
  /** Diferença da pessoa para a equipe (0,25 = 25% a mais de tempo). */
  diff: number | null;
  /** As médias usam só tarefas concluídas? (false = nenhuma concluída: entram as em andamento) */
  doneOnly: boolean;
  /** Menor e maior tempo da pessoa nesta tarefa. */
  range: [number, number];
  /** Estimativa média das tarefas (minutos), se houver. */
  estimated: number | null;
}

/**
 * Tarefas iguais (mesmo nome) que a pessoa fez em projetos diferentes, com a média dela e a das
 * outras pessoas. As médias usam as tarefas concluídas (uma tarefa em andamento ainda não tem o
 * tempo final); sem nenhuma concluída, usam todas.
 * `since`: só conta registros a partir deste dia (AAAA-MM-DD).
 */
export function sameTaskComparison({ entries, tasks, projects, userId, now = Date.now(), since }: Input & { since?: string }): SameTaskGroup[] {
  const taskBy = new Map(tasks.map((t) => [t.id, t]));
  const projectBy = new Map(projects.map((p) => [p.id, p]));
  // Minutos por (tarefa, pessoa)
  const pair = new Map<string, number>();
  for (const e of entries) {
    if (since && entryDay(e) < since) continue;
    const k = `${e.task_id}|${e.user_id}`;
    pair.set(k, (pair.get(k) ?? 0) + minutesOf(e, now));
  }
  const groups = new Map<string, { title: string; occ: Occurrence[] }>();
  for (const [k, minutes] of pair) {
    if (minutes <= 0) continue;
    const [taskId, uid] = k.split('|');
    const task = taskBy.get(taskId);
    if (!task) continue;
    const key = taskKey(task.title);
    if (!key) continue;
    const g = groups.get(key) ?? { title: task.title.trim(), occ: [] };
    g.occ.push({ task, project: task.project_id ? (projectBy.get(task.project_id) ?? null) : null, userId: uid, minutes, done: task.status === 'done', sharedWith: [] });
    groups.set(key, g);
  }

  const avg = (xs: Occurrence[]) => (xs.length ? xs.reduce((a, x) => a + x.minutes, 0) / xs.length : 0);
  const out: SameTaskGroup[] = [];
  for (const [key, g] of groups) {
    const mine = g.occ.filter((o) => o.userId === userId);
    for (const o of mine) o.sharedWith = g.occ.filter((x) => x.task.id === o.task.id && x.userId !== userId).map((x) => x.userId);
    // Equipe: a mesma tarefa em outros projetos (quem dividiu a mesma tarefa com a pessoa não é comparação)
    const myTasks = new Set(mine.map((o) => o.task.id));
    const others = g.occ.filter((o) => o.userId !== userId && !myTasks.has(o.task.id));
    // Só faz sentido comparar a mesma tarefa em pelo menos dois projetos (tarefas diferentes)
    if (!mine.length || new Set([...mine, ...others].map((o) => o.task.id)).size < 2) continue;
    const doneOnly = [...mine, ...others].some((o) => o.done);
    const pick = (xs: Occurrence[]) => (doneOnly ? xs.filter((o) => o.done) : xs);
    const myBase = pick(mine).length ? pick(mine) : mine;
    const myAvg = avg(myBase);
    const teamBase = pick(others);
    const teamAvg = teamBase.length ? avg(teamBase) : null;
    // Estimativa média por tarefa (cada tarefa uma vez, mesmo dividida)
    const est = [...new Map([...mine, ...others].map((o) => [o.task.id, o.task.estimated_hours])).values()].filter((h): h is number => !!h);
    const sorted = mine.map((o) => o.minutes).sort((a, b) => a - b);
    out.push({
      key,
      title: g.title,
      mine: [...mine].sort((a, b) => (b.task.completed_at ?? b.task.updated_at).localeCompare(a.task.completed_at ?? a.task.updated_at)),
      others,
      myAvg,
      teamAvg,
      diff: teamAvg ? myAvg / teamAvg - 1 : null,
      doneOnly,
      range: [sorted[0], sorted[sorted.length - 1]],
      estimated: est.length ? (est.reduce((a, h) => a + h, 0) / est.length) * 60 : null,
    });
  }
  // Mais tempo da pessoa primeiro
  return out.sort((a, b) => b.mine.reduce((s, o) => s + o.minutes, 0) - a.mine.reduce((s, o) => s + o.minutes, 0));
}

/** Leitura da diferença para a equipe: até 15% para mais ou para menos é "na média". */
export function diffTone(diff: number | null): 'faster' | 'slower' | 'even' | null {
  if (diff == null) return null;
  if (diff <= -0.15) return 'faster';
  if (diff >= 0.15) return 'slower';
  return 'even';
}
