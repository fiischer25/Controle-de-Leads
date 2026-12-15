import type { MouseEvent, ReactNode } from 'react';
import { CalendarDays, Check, CheckCircle2, ChevronDown, PauseCircle, HardHat, Hourglass, Pause, RotateCcw, type LucideIcon } from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { PROJECT_STATUS_STYLE } from '../../lib/status';
import { autoProjectStatus } from '../../lib/domain';
import type { Project, ProjectStatus, Task } from '../../lib/types';
import { cn, today } from '../../lib/utils';
import { CLIENT_PAUSE_STAGE, CLIENT_WAIT_STAGE, endWaits, openWait, pauseTransition, sinceLabel, startWait, waitDays } from '../../lib/clientWait';
import { Popover } from '../ui';
import { CLIENT_MEETING_STAGE, CONSTRUCTION_STAGE, FINISHED_STAGE, macroStage, PAUSED_STAGE } from './rail';

/** Etapas fixas do menu (além das etapas das tarefas), com ícone e cor próprios. */
const SPECIAL: Array<{ label: string; Icon: LucideIcon; text: string }> = [
  { label: CLIENT_MEETING_STAGE, Icon: CalendarDays, text: 'text-info-fg' },
  { label: CLIENT_WAIT_STAGE, Icon: Hourglass, text: 'text-warning-fg' },
  { label: CONSTRUCTION_STAGE, Icon: HardHat, text: 'text-sand-700' },
  { label: PAUSED_STAGE, Icon: Pause, text: 'text-stone-600' },
  { label: CLIENT_PAUSE_STAGE, Icon: PauseCircle, text: 'text-warning-fg' },
  { label: FINISHED_STAGE, Icon: CheckCircle2, text: 'text-success-fg' },
];
const specialOf = (label: string) => SPECIAL.find((x) => x.label === label);
/** Nome curto na lista (o completo fica no menu e no title). */
const shortLabel = (label: string) => (label === CLIENT_WAIT_STAGE ? 'Aguardando retorno' : label);

/** Cor do indicador pelo status interno: verde em andamento, laranja pausado, marrom obra. */
const DOT: Record<ProjectStatus, string> = {
  em_andamento: 'bg-success-solid shadow-[0_0_0_3px_rgb(var(--success-bg))]',
  pausado: 'bg-warning-solid shadow-[0_0_0_3px_rgb(var(--warning-bg))]',
  obra: 'bg-sand-500 shadow-[0_0_0_3px_rgb(var(--sand-200))]',
  nao_iniciado: 'border-[1.5px] border-stone-400 bg-transparent',
  concluido: 'bg-stone-400',
  cancelado: 'bg-stone-300',
};

/** Indicador do status interno do projeto (muda sozinho quando o status do projeto muda). */
export function ProjectStatusDot({ status, className }: { status: ProjectStatus; className?: string }) {
  const label = `Status do projeto: ${PROJECT_STATUS_STYLE[status].label}`;
  if (status === 'concluido') {
    return (
      <span role="img" aria-label={label} title={label} data-project-dot={status} className={cn('inline-flex h-3 w-3 shrink-0 items-center justify-center', className)}>
        <Check className="h-3 w-3 text-stone-500" strokeWidth={2.4} />
      </span>
    );
  }
  return <span role="img" aria-label={label} title={label} data-project-dot={status} className={cn('inline-block h-2.5 w-2.5 shrink-0 rounded-sm', DOT[status], className)} />;
}

const stop = (e: MouseEvent) => e.stopPropagation();

/** Há quantos dias o projeto está com o cliente (só com "Aguardando retorno cliente"). */
function WaitChip({ project, small }: { project: Project; small?: boolean }) {
  const w = openWait(project.client_waits);
  if (!w) return null;
  const days = waitDays(w, today());
  return (
    <span
      data-wait-days={days}
      title={`Com o cliente analisando ${w.phase} ${sinceLabel(days)}`}
      className={cn(
        'shrink-0 whitespace-nowrap rounded-sm px-1.5 tabular',
        small ? 'text-[11px]' : 'text-[11.5px]',
        days > 7 ? 'bg-danger-bg text-danger-fg' : 'bg-warning-bg text-warning-fg',
      )}
    >
      {sinceLabel(days)}
    </span>
  );
}

/**
 * Status da lista de projetos: a etapa macro (escolhida à mão, ex.: "Reunião com cliente", ou
 * automática pelas tarefas) com o indicador do status interno.
 */
export function ProjectStagePicker({
  project,
  rail,
  fallback,
  tasks,
}: {
  project: Project;
  rail: { phases: string[]; current: number };
  fallback?: string;
  /** Tarefas do projeto: ao sair de Obra, o status interno volta a seguir as tarefas. */
  tasks: Pick<Task, 'status'>[];
}) {
  const { updateProject } = useData();
  const toast = useToast();
  const stage = macroStage(project, rail, fallback);
  const set = (value: string | null) => {
    const patch: Partial<Project> = { macro_stage: value };
    // Aguardando retorno: guarda desde quando e qual etapa o cliente está analisando; ao sair, fecha o período
    const waiting = openWait(project.client_waits);
    if (value === CLIENT_WAIT_STAGE && !waiting) {
      const analyzed = rail.phases.includes(stage.label) ? stage.label : (rail.phases[rail.current] ?? stage.autoLabel);
      patch.client_waits = startWait(project.client_waits, analyzed, today());
    } else if (value !== CLIENT_WAIT_STAGE && waiting) patch.client_waits = endWaits(project.client_waits, today());
    // Obra e Em pausa na lista são também o status interno do projeto (e sair delas devolve ao automático)
    if (value === CONSTRUCTION_STAGE) Object.assign(patch, { status: 'obra', status_manual: true });
    else if (value === PAUSED_STAGE || value === CLIENT_PAUSE_STAGE) Object.assign(patch, { status: 'pausado', status_manual: true });
    else if (value === FINISHED_STAGE) Object.assign(patch, { status: 'concluido', status_manual: true });
    else if (project.status === 'obra' || project.status === 'pausado' || project.status === 'concluido')
      Object.assign(patch, { status: autoProjectStatus(tasks), status_manual: false });
    // Em pausa: guarda desde quando e em qual etapa o projeto parou (sair da pausa fecha o período)
    const pausePhase = rail.phases[rail.current] ?? (rail.phases.includes(stage.label) ? stage.label : stage.autoLabel);
    // Pausa do cliente aparece para ele no portal; Em pausa fica só no sistema
    const paused = pauseTransition(patch.client_waits ?? project.client_waits, patch.status ?? project.status, pausePhase, today(), value === CLIENT_PAUSE_STAGE ? 'client_pause' : 'pause');
    if (paused) patch.client_waits = paused;
    if ((project.macro_stage ?? null) === value && (patch.status ?? project.status) === project.status && !patch.client_waits) return;
    updateProject(project.id, patch)
      .then(() => {
        // Finalizado sai dos Ativos: avisa onde o projeto foi parar
        if (value === FINISHED_STAGE && project.status !== 'concluido') toast.success(`${project.name} finalizado. Está na aba Finalizados.`);
      })
      .catch(toast.error);
  };
  const special = specialOf(stage.label);
  // Voltar ao automático tira Obra e Em pausa: a etapa passa a ser a das tarefas
  const backToTasks =
    project.status === 'obra' || project.status === 'pausado' ? macroStage({ status: 'em_andamento', macro_stage: null }, rail, fallback).autoLabel : stage.autoLabel;
  const options = rail.phases.filter((ph) => !specialOf(ph));
  // Etapa escolhida que não está mais nas tarefas: continua no menu
  if (!stage.auto && !special && !options.includes(stage.label)) options.push(stage.label);
  return (
    <div onClick={stop} className="min-w-0">
      <Popover
        align="left"
        className="max-h-[min(420px,70vh)] w-72 overflow-y-auto"
        trigger={({ toggle }) => (
          <button
            type="button"
            onClick={toggle}
            aria-label={`Etapa de ${project.name}: ${stage.label}`}
            data-project-stage={stage.label}
            data-stage-auto={stage.auto ? 'sim' : 'nao'}
            className="flex max-w-full items-center gap-2 rounded-[2px] py-1 pl-1 pr-1.5 text-left text-[12.5px] transition-colors hover:bg-ink/[0.05]"
          >
            <ProjectStatusDot status={project.status} className="ml-0.5" />
            {special && <special.Icon className={cn('h-3.5 w-3.5 shrink-0', special.text)} strokeWidth={1.8} aria-hidden />}
            <span className={cn('min-w-0 truncate', special ? cn('font-medium', special.text) : 'text-ink')} title={stage.label}>
              {shortLabel(stage.label)}
            </span>
            {stage.label === CLIENT_WAIT_STAGE && <WaitChip project={project} />}
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-faint" strokeWidth={1.8} aria-hidden />
          </button>
        )}
      >
        {(close) => (
          <div onClick={stop} role="menu" aria-label={`Etapa de ${project.name}`}>
            <div className="px-2.5 pb-1 pt-1.5 text-[11.5px] font-medium uppercase tracking-[0.06em] text-faint">Etapa na lista</div>
            {SPECIAL.map((x) => (
              <Option
                key={x.label}
                active={!stage.auto && stage.label === x.label}
                icon={<x.Icon className={cn('h-4 w-4', x.text)} strokeWidth={1.8} />}
                onClick={() => {
                  close();
                  set(x.label);
                }}
              >
                {x.label}
              </Option>
            ))}
            {options.length > 0 && <div className="mx-2 my-1 border-t border-line" />}
            {options.map((ph) => (
              <Option
                key={ph}
                active={!stage.auto && stage.label === ph}
                onClick={() => {
                  close();
                  set(ph);
                }}
              >
                {ph}
              </Option>
            ))}
            <div className="mx-2 my-1 border-t border-line" />
            <Option
              active={stage.auto}
              icon={<RotateCcw className="h-4 w-4 text-faint" strokeWidth={1.8} />}
              onClick={() => {
                close();
                set(null);
              }}
            >
              Automático (pelas tarefas)
              <span className="block truncate text-[12px] text-faint">{backToTasks}</span>
            </Option>
          </div>
        )}
      </Popover>
    </div>
  );
}

function Option({ active, icon, onClick, children }: { active: boolean; icon?: ReactNode; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={active}
      onClick={onClick}
      className={cn('flex w-full items-start gap-2.5 rounded-sm px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-canvas', active ? 'font-medium text-ink' : 'text-stone-800')}
    >
      <span className="mt-px flex h-4 w-4 shrink-0 items-center justify-center">{icon ?? (active ? <Check className="h-3.5 w-3.5 text-ink" strokeWidth={2} /> : null)}</span>
      <span className="min-w-0 flex-1">{children}</span>
      {icon && active && <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink" strokeWidth={2} />}
    </button>
  );
}

/** Etapa macro só para leitura (cartões), com o indicador do status interno. */
export function ProjectStageTag({ project, rail, fallback }: { project: Project; rail: { phases: string[]; current: number }; fallback?: string }) {
  const stage = macroStage(project, rail, fallback);
  const special = specialOf(stage.label);
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-sm bg-ink/[0.04] px-2 py-0.5 text-[12px]" data-project-stage={stage.label}>
      <ProjectStatusDot status={project.status} />
      {special && <special.Icon className={cn('h-3 w-3 shrink-0', special.text)} strokeWidth={1.8} aria-hidden />}
      <span className={cn('min-w-0 truncate', special ? cn('font-medium', special.text) : 'text-stone-700')} title={stage.label}>
        {shortLabel(stage.label)}
      </span>
      {stage.label === CLIENT_WAIT_STAGE && <WaitChip project={project} small />}
    </span>
  );
}
