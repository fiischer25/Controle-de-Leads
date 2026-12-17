// Tempo parado do projeto, por etapa: dias com o cliente analisando, aguardando a prefeitura (os
// dois pelas tarefas "Aguardando cliente" / "Aguardando prefeitura"), em pausa a pedido do cliente
// e em pausa interna, com os totais e a parte do tempo do projeto.

import { Hourglass, Landmark, Pause, PauseCircle, type LucideIcon } from 'lucide-react';
import { stopSummary, type PhaseWait, type StopRow } from '../../lib/clientWait';
import type { Project } from '../../lib/types';
import { cn, today } from '../../lib/utils';
import { SectionHeader } from '../ui';

const days = (n: number) => `${n} ${n === 1 ? 'dia' : 'dias'}`;

/** Colunas de tempo: com o cliente, prefeitura, pausa do cliente e pausa interna. */
const KINDS: Array<{ key: keyof Pick<StopRow, 'client' | 'city' | 'clientPause' | 'pause'>; label: string; short: string; Icon: LucideIcon; tone: string; hint: string }> = [
  { key: 'client', label: 'Com o cliente', short: 'cliente', Icon: Hourglass, tone: 'text-warning-fg', hint: 'Tarefas "Aguardando cliente" (aparece para ele no portal)' },
  { key: 'city', label: 'Prefeitura', short: 'prefeitura', Icon: Landmark, tone: 'text-info-fg', hint: 'Tarefas "Aguardando prefeitura" (aparece no portal)' },
  { key: 'clientPause', label: 'Pausa do cliente', short: 'pausa do cliente', Icon: PauseCircle, tone: 'text-warning-fg', hint: 'Pausa a pedido do cliente (aparece para ele no portal)' },
  { key: 'pause', label: 'Em pausa', short: 'pausa interna', Icon: Pause, tone: 'text-stone-700', hint: 'Pausa interna (só no sistema)' },
];
const COLS = 'sm:grid sm:grid-cols-[minmax(0,1fr)_110px_110px_120px_100px_70px] sm:gap-x-5';

export function StopTimePanel({ project, phases }: { project: Project; phases: string[] }) {
  const s = stopSummary(project.client_waits, today(), phases, project);
  if (!s.rows.length) return null;
  const totals = { client: s.clientDays, city: s.cityDays, clientPause: s.clientPauseDays, pause: s.pauseDays };
  return (
    <section aria-labelledby="tempo-parado" className="panel mt-6" data-stop-time>
      <SectionHeader
        id="tempo-parado"
        title="Tempo parado"
        aside={
          <span className="text-[13px] tabular text-muted" data-stop-total={s.days}>
            {days(s.days)}
            {s.share != null && s.projectDays > 0 && <span className="text-faint"> · {Math.round(s.share * 100)}% dos {s.projectDays} dias do projeto</span>}
          </span>
        }
      />
      <div className={cn(COLS, 'hidden border-t border-hairline py-2 text-[12px] text-faint')}>
        <span>Etapa</span>
        {KINDS.map((k) => (
          <span key={k.key} className="flex items-center gap-1 whitespace-nowrap" title={k.hint}>
            <k.Icon className="h-3 w-3 shrink-0" strokeWidth={1.8} /> {k.label}
          </span>
        ))}
        <span className="text-right">Total</span>
      </div>
      <ul>
        {s.rows.map((r) => (
          <li
            key={r.phase}
            className={cn(COLS, 'items-baseline border-t border-hairline py-2.5 text-[13.5px]')}
            data-stop-phase={r.phase}
            data-client-days={r.client?.days ?? 0}
            data-city-days={r.city?.days ?? 0}
            data-client-pause-days={r.clientPause?.days ?? 0}
            data-pause-days={r.pause?.days ?? 0}
          >
            <span className="flex min-w-0 items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-ink">{r.phase}</span>
              <span className="shrink-0 font-medium tabular text-ink sm:hidden">{days(r.days)}</span>
            </span>
            {/* Celular: só os tipos com dias, numa linha abaixo do nome */}
            <span className="mt-0.5 flex flex-wrap gap-x-3 text-[12.5px] sm:hidden">
              {KINDS.filter((k) => r[k.key]).map((k) => (
                <span key={k.key} className={cn('inline-flex items-center gap-1 tabular', k.tone)}>
                  <k.Icon className="h-3 w-3" strokeWidth={1.8} aria-hidden />
                  {k.short}: {days(r[k.key]!.days)}
                  {r[k.key]!.open && ' (agora)'}
                </span>
              ))}
            </span>
            {KINDS.map((k) => (
              <Cell key={k.key} w={r[k.key]} tone={k.tone} />
            ))}
            <span className="hidden text-right font-medium tabular text-ink sm:block">{days(r.days)}</span>
          </li>
        ))}
        <li className={cn(COLS, 'items-baseline border-t border-line py-2.5 text-[13.5px] font-semibold')}>
          <span className="flex items-baseline justify-between gap-3">
            Total
            <span className="tabular sm:hidden">{days(s.days)}</span>
          </span>
          <span className="mt-0.5 flex flex-wrap gap-x-3 text-[12.5px] font-medium sm:hidden">
            {KINDS.filter((k) => totals[k.key] > 0).map((k) => (
              <span key={k.key} className={cn('tabular', k.tone)}>
                {k.short}: {days(totals[k.key])}
              </span>
            ))}
          </span>
          {KINDS.map((k) => (
            <span key={k.key} className={cn('hidden tabular sm:block', k.tone)}>
              {days(totals[k.key])}
            </span>
          ))}
          <span className="hidden text-right tabular sm:block">{days(s.days)}</span>
        </li>
      </ul>
      <p className="mt-1 text-[12px] text-faint">
        Dias corridos. Cliente e prefeitura contam pelas tarefas “Aguardando cliente” e “Aguardando prefeitura”, na etapa de cada tarefa. O tempo com o
        cliente, na prefeitura e a pausa do cliente aparecem para ele no portal; a pausa interna fica só no sistema.
      </p>
    </section>
  );
}

function Cell({ w, tone }: { w: PhaseWait | null; tone: string }) {
  if (!w) return <span className="hidden tabular text-faint sm:block">—</span>;
  return (
    <span className={cn('hidden whitespace-nowrap tabular sm:block', tone)}>
      {days(w.days)}
      {w.times > 1 && <span className="text-[12px] text-faint"> · {w.times}x</span>}
      {w.open && <span className="ml-1.5 rounded-[2px] border border-current px-1 text-[11px] font-medium">agora</span>}
    </span>
  );
}
