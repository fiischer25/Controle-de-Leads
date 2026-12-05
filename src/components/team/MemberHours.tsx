// Equipe → clicar na pessoa: horas do mês (com troca de mês), por dia, por projeto e por tarefa, e
// a comparação de tarefas iguais (mesmo nome em projetos diferentes) com a média da equipe.

import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, Check, Minus } from 'lucide-react';
import { useData } from '../../context/DataContext';
import { monthKey } from '../../lib/finance';
import { diffTone, memberMonth, prevMonth, sameTaskComparison, type SameTaskGroup } from '../../lib/memberHours';
import { TASK_STATUS_STYLE } from '../../lib/status';
import type { Profile } from '../../lib/types';
import { cn, formatMinutes, MONTHS_FULL, parseDate, today } from '../../lib/utils';
import { BarRow, MetricRow, SectionHeader } from '../ui';
import { MonthPicker } from '../finance/MonthPicker';
import { useOpenTask } from '../tasks/useOpenTask';

const monthName = (m: string) => MONTHS_FULL[Number(m.slice(5, 7)) - 1].toLowerCase();
const pct = (d: number) => `${d > 0 ? '+' : ''}${Math.round(d * 100)}%`;

export function MemberHours({ member }: { member: Profile }) {
  const { db, maps } = useData();
  const openTask = useOpenTask();
  const [params, setParams] = useSearchParams();
  const raw = params.get('mes') ?? '';
  const month = /^\d{4}-\d{2}$/.test(raw) ? raw : monthKey(today());
  const setMonth = (m: string) => {
    const next = new URLSearchParams(params);
    if (m === monthKey(today())) next.delete('mes');
    else next.set('mes', m);
    setParams(next, { replace: true });
  };
  const first = member.name.split(' ')[0];

  const data = useMemo(
    () => memberMonth({ entries: db.time_entries, tasks: db.tasks, projects: db.projects, userId: member.id, month }),
    [db.time_entries, db.tasks, db.projects, member.id, month],
  );
  const groups = useMemo(
    () => sameTaskComparison({ entries: db.time_entries, tasks: db.tasks, projects: db.projects, userId: member.id }),
    [db.time_entries, db.tasks, db.projects, member.id],
  );
  const marked = useMemo(
    () => new Set(db.time_entries.filter((e) => e.user_id === member.id).map((e) => e.started_at.slice(0, 7))),
    [db.time_entries, member.id],
  );

  const delta = data.minutes - data.prevMinutes;
  const maxProject = Math.max(1, ...data.projects.map((p) => p.minutes));
  const maxDay = Math.max(1, ...data.byDay.map((d) => d.minutes));
  const [y, mo] = month.split('-').map(Number);
  const daysInMonth = new Date(y, mo, 0).getDate();

  return (
    <div className="space-y-6" data-member-hours={member.id} data-month={month}>
      <section aria-labelledby="horas-membro" className="panel">
        <SectionHeader id="horas-membro" title={`Horas de ${first}`} aside={<MonthPicker value={month} onChange={setMonth} marked={marked} />} />
        <MetricRow
          className="mt-1"
          label={`Em ${monthName(month)} de ${y}`}
          items={[
            {
              label: 'Horas no mês',
              value: <span data-member-month-total>{formatMinutes(data.minutes)}</span>,
              sub: data.prevMinutes || data.minutes ? `${delta >= 0 ? '+' : '−'}${formatMinutes(Math.abs(delta))} vs ${monthName(prevMonth(month))}` : undefined,
            },
            { label: 'Dias com registro', value: data.days },
            { label: 'Média por dia', value: data.days ? formatMinutes(data.avgPerDay) : '—', sub: 'nos dias com registro' },
            { label: 'Tarefas', value: data.tasks.length, sub: `${data.projects.filter((p) => p.project).length} ${data.projects.length === 1 ? 'projeto' : 'projetos'}` },
          ]}
        />

        {data.minutes === 0 ? (
          <p className="mt-5 border-t border-hairline py-5 text-[13px] text-faint">Nenhuma hora registrada em {monthName(month)}.</p>
        ) : (
          <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <div>
              <h3 className="mb-3 text-[12px] font-medium uppercase tracking-[0.08em] text-faint">Por dia</h3>
              <div className="flex h-24 items-end gap-[2px]" aria-label="Horas por dia">
                {Array.from({ length: daysInMonth }, (_, i) => {
                  const day = `${month}-${String(i + 1).padStart(2, '0')}`;
                  const m = data.byDay.find((d) => d.day === day)?.minutes ?? 0;
                  const weekend = [0, 6].includes(parseDate(day).getDay());
                  return (
                    <div key={day} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${i + 1}/${month.slice(5)}: ${m ? formatMinutes(m) : 'sem registro'}`}>
                      <div className={cn('w-full', m ? 'bg-ink' : weekend ? 'bg-transparent' : 'bg-stone-100')} style={{ height: m ? `${Math.max(4, (m / maxDay) * 100)}%` : '3px' }} />
                    </div>
                  );
                })}
              </div>
              <div className="mt-1.5 flex justify-between text-[11px] tabular text-faint">
                <span>1</span>
                <span>{Math.ceil(daysInMonth / 2)}</span>
                <span>{daysInMonth}</span>
              </div>
            </div>
            <div>
              <h3 className="mb-3 text-[12px] font-medium uppercase tracking-[0.08em] text-faint">Por projeto</h3>
              <div className="space-y-3">
                {data.projects.map((p) => (
                  <BarRow key={p.project?.id ?? 'sem'} label={p.project?.name ?? 'Sem projeto'} value={p.minutes} max={maxProject} display={formatMinutes(p.minutes)} />
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {data.tasks.length > 0 && (
        <section aria-labelledby="horas-tarefas" className="panel">
          <SectionHeader id="horas-tarefas" title={`Horas por tarefa em ${monthName(month)}`} aside={<span className="text-[13px] tabular text-faint">{data.tasks.length}</span>} />
          <div className="hidden grid-cols-[minmax(0,1fr)_90px_110px_90px_120px] gap-4 border-t border-hairline py-2 text-[12px] text-faint md:grid">
            <span>Tarefa</span>
            <span className="text-right">No mês</span>
            <span className="text-right">Total de {first}</span>
            <span className="text-right">Estimado</span>
            <span>Status</span>
          </div>
          <ul>
            {data.tasks.map((r) => {
              const over = r.estimated != null && r.teamTotal > r.estimated;
              return (
                <li key={r.task.id}>
                  <button
                    type="button"
                    onClick={() => openTask(r.task.id)}
                    data-member-task={r.task.title}
                    className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-t border-hairline py-3 text-left transition-colors hover:bg-ink/[0.025] md:grid-cols-[minmax(0,1fr)_90px_110px_90px_120px]"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[13.5px] text-ink">{r.task.title}</span>
                      <span className="block truncate text-[12px] text-faint">
                        {[r.project?.name, r.task.phase].filter(Boolean).join(' · ') || 'Sem projeto'}
                        {r.days > 1 && ` · ${r.days} dias`}
                      </span>
                    </span>
                    <span className="text-right text-[13.5px] font-medium tabular text-ink" data-task-month>
                      {formatMinutes(r.minutes)}
                    </span>
                    <span className="col-span-2 text-[12px] tabular text-faint md:col-span-1 md:text-right md:text-[13px] md:text-stone-700">
                      <span className="md:hidden">Total de {first}: </span>
                      {formatMinutes(r.total)}
                      {r.teamTotal > r.total && <span className="block text-[11.5px] text-faint max-md:inline max-md:before:content-['_·_']">equipe {formatMinutes(r.teamTotal)}</span>}
                    </span>
                    <span className={cn('hidden text-right text-[13px] tabular md:block', over ? 'text-danger-fg' : 'text-muted')} title={over ? 'A equipe já passou da estimativa' : undefined}>
                      {r.estimated != null ? formatMinutes(r.estimated) : '—'}
                    </span>
                    <span className="hidden text-[12.5px] text-muted md:block">{TASK_STATUS_STYLE[r.task.status].label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section aria-labelledby="tarefas-iguais" className="panel" data-same-tasks>
        <SectionHeader id="tarefas-iguais" title="Tarefas iguais: comparação" />
        <p className="-mt-1 mb-3 text-[12.5px] leading-relaxed text-faint">
          A mesma tarefa (mesmo nome) em projetos diferentes, desde o começo. As médias usam as tarefas concluídas; a média da equipe não conta tarefas
          divididas com {first}. Até 15% de diferença conta como na média.
        </p>
        {groups.length === 0 ? (
          <p className="border-t border-hairline py-5 text-[13px] text-faint">
            Ainda não há tarefas iguais para comparar: aparecem aqui quando {first} ou outra pessoa registrar horas na mesma tarefa em mais de um projeto.
          </p>
        ) : (
          <ul>
            {groups.map((g) => (
              <SameTaskRow key={g.key} group={g} first={first} names={(id) => maps.profiles[id]?.name.split(' ')[0] ?? '—'} onOpen={openTask} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const TONE = {
  faster: { cls: 'bg-success-bg text-success-fg', Icon: ArrowDownRight, text: 'mais rápido' },
  slower: { cls: 'bg-warning-bg text-warning-fg', Icon: ArrowUpRight, text: 'mais lento' },
  even: { cls: 'bg-stone-100 text-stone-600', Icon: Minus, text: 'na média' },
} as const;

function SameTaskRow({ group: g, first, names, onOpen }: { group: SameTaskGroup; first: string; names: (id: string) => string; onOpen: (id: string) => void }) {
  const tone = diffTone(g.diff);
  const t = tone ? TONE[tone] : null;
  const othersBy = [...new Set(g.others.map((o) => o.userId))].map(names);
  return (
    <li className="border-t border-hairline py-4" data-same-task={g.title}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <div className="text-[14px] font-medium text-ink">{g.title}</div>
          <div className="text-[12px] text-faint">
            {first}: {g.mine.length} {g.mine.length === 1 ? 'vez' : 'vezes'}
            {g.mine.length > 1 && ` · de ${formatMinutes(g.range[0])} a ${formatMinutes(g.range[1])}`}
            {g.others.length > 0 && ` · equipe: ${g.others.length} ${g.others.length === 1 ? 'vez' : 'vezes'} (${othersBy.join(', ')})`}
            {!g.doneOnly && ' · nenhuma concluída ainda'}
          </div>
        </div>
        <div className="flex w-full flex-wrap items-center gap-x-5 gap-y-2 sm:w-auto sm:text-right">
          <div>
            <div className="whitespace-nowrap text-[11.5px] text-faint">Média de {first}</div>
            <div className="text-[15px] font-semibold tabular text-ink" data-my-avg>
              {formatMinutes(g.myAvg)}
            </div>
          </div>
          <div>
            <div className="whitespace-nowrap text-[11.5px] text-faint">Média da equipe</div>
            <div className="text-[15px] font-semibold tabular text-stone-700" data-team-avg>
              {g.teamAvg != null ? formatMinutes(g.teamAvg) : '—'}
            </div>
          </div>
          {g.estimated != null && (
            <div className="hidden sm:block">
              <div className="text-[11.5px] text-faint">Estimado</div>
              <div className="text-[15px] tabular text-muted">{formatMinutes(g.estimated)}</div>
            </div>
          )}
          {t && g.diff != null && (
            <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-[2px] px-2 py-1 text-[12px] font-medium', t.cls)} data-diff={tone}>
              <t.Icon className="h-3.5 w-3.5" strokeWidth={2} />
              {pct(g.diff)} · {t.text}
            </span>
          )}
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {g.mine.map((o) => (
          <button
            key={o.task.id}
            type="button"
            onClick={() => onOpen(o.task.id)}
            className="inline-flex items-center gap-1.5 rounded-[2px] border border-line bg-subtle px-2 py-1 text-[12px] text-stone-700 hover:border-line-strong hover:text-ink"
            title={o.done ? 'Concluída' : 'Em andamento: tempo ainda pode aumentar'}
          >
            {o.done ? <Check className="h-3 w-3 text-success-fg" strokeWidth={2.4} /> : <span className="h-1.5 w-1.5 bg-info-solid" aria-hidden />}
            <span className="max-w-[180px] truncate">{o.project?.name ?? 'Sem projeto'}</span>
            {o.project?.area_m2 ? <span className="text-faint">{o.project.area_m2} m²</span> : null}
            <span className="font-medium tabular text-ink">{formatMinutes(o.minutes)}</span>
            {o.sharedWith.length > 0 && <span className="text-faint">· dividida com {o.sharedWith.map(names).join(', ')}</span>}
          </button>
        ))}
      </div>
      {g.others.length > 0 && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5" data-team-occurrences>
          <span className="text-[11.5px] text-faint">Equipe:</span>
          {g.others.map((o) => (
            <button
              key={`${o.task.id}-${o.userId}`}
              type="button"
              onClick={() => onOpen(o.task.id)}
              className="inline-flex items-center gap-1.5 rounded-[2px] px-1.5 py-0.5 text-[12px] text-muted hover:bg-ink/[0.04] hover:text-ink"
              title={o.done ? 'Concluída' : 'Em andamento: tempo ainda pode aumentar'}
            >
              <span className="text-stone-700">{names(o.userId)}</span>
              <span className="max-w-[160px] truncate">{o.project?.name ?? 'Sem projeto'}</span>
              <span className="tabular text-stone-700">{formatMinutes(o.minutes)}</span>
              {!o.done && <span className="text-faint">(em andamento)</span>}
            </button>
          ))}
        </div>
      )}
    </li>
  );
}
