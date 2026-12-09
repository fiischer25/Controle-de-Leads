// Tempo parado do projeto, por etapa: dias com o cliente analisando ("Aguardando retorno
// cliente") e dias em pausa, com os totais e a parte do tempo do projeto.

import { Hourglass, Pause } from 'lucide-react';
import { stopSummary, type PhaseWait } from '../../lib/clientWait';
import type { Project } from '../../lib/types';
import { cn, today } from '../../lib/utils';
import { SectionHeader } from '../ui';

const days = (n: number) => `${n} ${n === 1 ? 'dia' : 'dias'}`;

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
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-6 border-t border-hairline py-2 text-[12px] text-faint sm:grid-cols-[minmax(0,1fr)_150px_150px_90px]">
        <span>Etapa</span>
        <span className="flex items-center gap-1">
          <Hourglass className="h-3 w-3" strokeWidth={1.8} /> Com o cliente
        </span>
        <span className="flex items-center gap-1">
          <Pause className="h-3 w-3" strokeWidth={1.8} /> Em pausa
        </span>
        <span className="hidden text-right sm:block">Total</span>
      </div>
      <ul>
        {s.rows.map((r) => (
          <li
            key={r.phase}
            className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-x-6 border-t border-hairline py-2.5 text-[13.5px] sm:grid-cols-[minmax(0,1fr)_150px_150px_90px]"
            data-stop-phase={r.phase}
            data-client-days={r.client?.days ?? 0}
            data-pause-days={r.pause?.days ?? 0}
          >
            <span className="min-w-0 truncate text-ink">{r.phase}</span>
            <Cell w={r.client} tone="text-warning-fg" />
            <Cell w={r.pause} tone="text-stone-700" />
            <span className="hidden text-right font-medium tabular text-ink sm:block">{days(r.days)}</span>
          </li>
        ))}
        <li className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-x-6 border-t border-line py-2.5 text-[13.5px] font-semibold sm:grid-cols-[minmax(0,1fr)_150px_150px_90px]">
          <span>Total</span>
          <span className="tabular text-warning-fg">{days(s.clientDays)}</span>
          <span className="tabular text-stone-700">{days(s.pauseDays)}</span>
          <span className="hidden text-right tabular sm:block">{days(s.days)}</span>
        </li>
      </ul>
      <p className="mt-1 text-[12px] text-faint">Dias corridos. O tempo com o cliente aparece para ele no portal, por etapa; o tempo em pausa fica só no sistema.</p>
    </section>
  );
}

function Cell({ w, tone }: { w: PhaseWait | null; tone: string }) {
  if (!w) return <span className="tabular text-faint">—</span>;
  return (
    <span className={cn('tabular', tone)}>
      {days(w.days)}
      {w.times > 1 && <span className="text-[12px] text-faint"> · {w.times}x</span>}
      {w.open && <span className="ml-1.5 rounded-[2px] border border-current px-1 text-[11px] font-medium">agora</span>}
    </span>
  );
}
