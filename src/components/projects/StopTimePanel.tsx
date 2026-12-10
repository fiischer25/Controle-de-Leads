// Tempo parado do projeto, por etapa: dias com o cliente analisando ("Aguardando retorno
// cliente"), em pausa a pedido do cliente e em pausa interna, com os totais e a parte do tempo
// do projeto.

import { Hourglass, Pause, PauseCircle } from 'lucide-react';
import { stopSummary, type PhaseWait } from '../../lib/clientWait';
import type { Project } from '../../lib/types';
import { cn, today } from '../../lib/utils';
import { SectionHeader } from '../ui';

const days = (n: number) => `${n} ${n === 1 ? 'dia' : 'dias'}`;
const COLS = 'grid grid-cols-[minmax(0,1fr)_56px_88px_50px] gap-x-2 sm:grid-cols-[minmax(0,1fr)_130px_130px_130px_80px] sm:gap-x-6';
/** Valores: à direita no celular (colunas estreitas), à esquerda na tela larga. */
const VAL = 'max-sm:justify-end max-sm:text-right';

export function StopTimePanel({ project, phases }: { project: Project; phases: string[] }) {
  const s = stopSummary(project.client_waits, today(), phases, project);
  if (!s.rows.length) return null;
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
      <div className={cn(COLS, 'border-t border-hairline py-2 text-[12px] text-faint')}>
        <span>Etapa</span>
        <span className={cn('flex items-center gap-1', VAL)} title="Cliente analisando ou aguardando a resposta dele">
          <Hourglass className="h-3 w-3 shrink-0 max-sm:hidden" strokeWidth={1.8} /> <span className="whitespace-nowrap"><span className="max-sm:hidden">Com o cliente</span><span className="sm:hidden">Cliente</span></span>
        </span>
        <span className={cn('flex items-center gap-1', VAL)} title="Pausa a pedido do cliente (aparece para ele no portal)">
          <PauseCircle className="h-3 w-3 shrink-0 max-sm:hidden" strokeWidth={1.8} /> <span className="whitespace-nowrap">Pausa <span className="max-sm:hidden">do </span>cliente</span>
        </span>
        <span className={cn('flex items-center gap-1', VAL)} title="Pausa interna (só no sistema)">
          <Pause className="h-3 w-3 shrink-0 max-sm:hidden" strokeWidth={1.8} /> <span className="whitespace-nowrap"><span className="max-sm:hidden">Em pausa</span><span className="sm:hidden">Interna</span></span>
        </span>
        <span className="hidden text-right sm:block">Total</span>
      </div>
      <ul>
        {s.rows.map((r) => (
          <li
            key={r.phase}
            className={cn(COLS, 'items-baseline border-t border-hairline py-2.5 text-[13.5px]')}
            data-stop-phase={r.phase}
            data-client-days={r.client?.days ?? 0}
            data-client-pause-days={r.clientPause?.days ?? 0}
            data-pause-days={r.pause?.days ?? 0}
          >
            <span className="min-w-0 truncate text-ink">{r.phase}</span>
            <Cell w={r.client} tone="text-warning-fg" />
            <Cell w={r.clientPause} tone="text-warning-fg" />
            <Cell w={r.pause} tone="text-stone-700" />
            <span className="hidden text-right font-medium tabular text-ink sm:block">{days(r.days)}</span>
          </li>
        ))}
        <li className={cn(COLS, 'items-baseline border-t border-line py-2.5 text-[13.5px] font-semibold')}>
          <span>Total</span>
          <span className={cn('tabular text-warning-fg', VAL)}>{days(s.clientDays)}</span>
          <span className={cn('tabular text-warning-fg', VAL)}>{days(s.clientPauseDays)}</span>
          <span className={cn('tabular text-stone-700', VAL)}>{days(s.pauseDays)}</span>
          <span className="hidden text-right tabular sm:block">{days(s.days)}</span>
        </li>
      </ul>
      <p className="mt-1 text-[12px] text-faint">
        Dias corridos. O tempo com o cliente e a pausa do cliente aparecem para ele no portal, por etapa; a pausa interna fica só no sistema.
      </p>
    </section>
  );
}

function Cell({ w, tone }: { w: PhaseWait | null; tone: string }) {
  if (!w) return <span className={cn('tabular text-faint', VAL)}>—</span>;
  return (
    <span className={cn('whitespace-nowrap tabular', tone, VAL)}>
      {days(w.days)}
      {w.times > 1 && <span className="text-[12px] text-faint max-sm:hidden"> · {w.times}x</span>}
      {w.open && <span className="ml-1.5 rounded-[2px] border border-current px-1 text-[11px] font-medium max-sm:hidden">agora</span>}
    </span>
  );
}
