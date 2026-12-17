import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Landmark, PauseCircle, ExternalLink, Eye, HardHat, Hourglass, Pause, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useData } from '../context/DataContext';
import { ProjectFinanceTab } from '../components/finance/ProjectFinanceTab';
import { PlannedActualTab } from '../components/projects/PlannedActualTab';
import { ProjectTasksTable } from '../components/projects/ProjectTasksTable';
import { ClientEditModal } from '../components/clients/ClientEditModal';
import { ClientFilesSection } from '../components/projects/ClientFilesSection';
import { ProjectMinutes } from '../components/projects/ProjectMinutes';
import { DeletePhaseDialog, PhaseMenu, useCanDeletePhase } from '../components/projects/DeletePhase';
import { StopTimePanel } from '../components/projects/StopTimePanel';
import { PortalOutdatedNotice } from '../components/clients/PortalOutdatedNotice';
import { WonDealModal } from '../components/leads/WonDealModal';
import { FilesSection } from '../components/files/FilesSection';
import { planSummary } from '../lib/paymentPlan';
import { SaveAsTemplateModal } from '../components/projects/SaveAsTemplateModal';
import { useMediaQuery } from '../lib/useMediaQuery';
import { useToast } from '../context/ToastContext';
import { PROJECT_STATUS, PROJECT_STATUS_ORDER } from '../lib/constants';
import { autoProjectStatus, orderedPhases, projectCurrentPhase, totalMinutes } from '../lib/domain';
import type { Project, ProjectStatus, Task } from '../lib/types';
import { CONSTRUCTION_STAGE, FINISHED_STAGE, PAUSED_STAGE } from '../components/projects/rail';
import { CITY_WAIT_STAGE, CLIENT_PAUSE_STAGE, CLIENT_WAIT_STAGE, daysLabel as waitDaysLabel, endListWaits, endWaits, openPause, openWaits, pauseTransition, setPauseKind, sinceLabel, totalWaitDays, waitDays, waitsByPhase } from '../lib/clientWait';
import {
  byPosition,
  cn,
  deadlineState,
  dueLabel,
  formatDate,
  formatDateShort,
  formatDateTime,
  formatMinutes,
  formatMoney,
  formatNumber,
  formatRelative,
  today,
  uid,
} from '../lib/utils';
import { CSS_COLOR } from '../lib/status';
import {
  ActionLink,
  Avatar,
  BackLink,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  IconButton,
  Input,
  Listbox,
  MetricRow,
  Modal,
  PageHeader,
  SectionHeader,
  Select,
  Switch,
  Tabs,
  Textarea,
  UserSelect,
} from '../components/ui';
import { TaskRow } from '../components/tasks/TaskRow';
import { TaskFormModal } from '../components/tasks/TaskFormModal';
import { useOpenTask } from '../components/tasks/useOpenTask';
import { GanttChart } from '../components/projects/GanttChart';
import { MemberPicker } from '../components/projects/ProjectFields';
import { useProjectSummaries } from '../components/projects/useProjectSummaries';
import { AssigneePicker } from '../components/tasks/AssigneePicker';
import { commonAssignee } from '../components/tasks/taskBuckets';

/** Opção do seletor de status que volta ao automático. */
const AUTO = '__auto';

type Tab = 'tasks' | 'timeline' | 'team' | 'info' | 'minutes' | 'finance' | 'planned' | 'activity';

export default function ProjectDetailPage() {
  const { id } = useParams();
  const { db, maps, isAdmin, settings, updateProject, updateTask, deleteProject, applyTemplates, createTask, assignTasks, can } = useData();
  const summary = useProjectSummaries().find((s) => s.project.id === id);
  const toast = useToast();
  const navigate = useNavigate();
  const openTask = useOpenTask();
  const [params] = useSearchParams();
  // ?aba=financeiro abre direto no Financeiro (link da Rentabilidade); ?aba=informacoes, nas Informações
  const [tab, setTab] = useState<Tab>(() =>
    can('financeiro') && params.get('aba') === 'financeiro'
      ? 'finance'
      : can('financeiro') && params.get('aba') === 'previsto'
        ? 'planned'
        : params.get('aba') === 'informacoes'
          ? 'info'
          : params.get('aba') === 'atas'
            ? 'minutes'
            : 'tasks',
  );
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [newTask, setNewTask] = useState<{ phase: string | null } | null>(null);
  const [quick, setQuick] = useState<Record<string, string>>({});
  const [hideDone, setHideDone] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [deletingPhase, setDeletingPhase] = useState<string | null>(null);
  const canDeletePhase = useCanDeletePhase();
  // Tela larga: tabela por etapas (como a referência); celular e tablet: lista
  const wide = useMediaQuery('(min-width: 1180px)');

  if (!summary) {
    return (
      <div>
        <BackLink to="/projetos">Projetos</BackLink>
        <EmptyState title="Projeto não encontrado" description="Ele pode ter sido excluído." className="py-20" />
      </div>
    );
  }

  const { project, client, type, tasks, progress, phase, people } = summary;
  const st = PROJECT_STATUS[project.status];
  const finished = project.status === 'concluido' || project.status === 'cancelado';
  const phases = orderedPhases(tasks);
  const open = tasks.filter((t) => t.status !== 'done');
  const overdue = open.filter((t) => t.due_date && t.due_date < today());
  const minutes = summary.minutes;
  const estimated = tasks.reduce((a, t) => a + (t.estimated_hours ?? 0), 0);
  const manager = project.manager_id ? maps.profiles[project.manager_id] : null;
  const dueState = deadlineState(project.due_date, finished, settings.due_soon_days);
  const currentIdx = project.status === 'concluido' ? phases.length : open.length === 0 && tasks.length ? phases.length : phases.indexOf(phase);
  // Todas as tarefas concluídas: pergunta se o projeto foi finalizado ou segue em obra
  const allDone = tasks.length > 0 && open.length === 0 && (project.status === 'nao_iniciado' || project.status === 'em_andamento' || project.status === 'pausado');
  // Com o cliente analisando (Aguardando retorno cliente) e o tempo de cada etapa com ele
  // Tarefas "Aguardando cliente": o período mais antigo em aberto e as etapas com o cliente
  const openNow = openWaits(project.client_waits);
  const waiting = openNow[0] ?? null;
  const waitingPhases = [...new Set(openNow.map((w) => w.phase))];
  const waitingTasks = tasks.filter((t) => t.status === 'waiting');
  // Tarefas "Aguardando prefeitura": o mesmo, contado à parte
  const cityNow = openWaits(project.client_waits, 'city');
  const cityWaiting = cityNow[0] ?? null;
  const cityPhases = [...new Set(cityNow.map((w) => w.phase))];
  const cityTasks = tasks.filter((t) => t.status === 'city');
  const cityByPhase = waitsByPhase(project.client_waits, today(), 'city');
  const waitedByPhase = waitsByPhase(project.client_waits, today());
  const pausedByPhase = waitsByPhase(project.client_waits, today(), 'pause');
  const clientPausedByPhase = waitsByPhase(project.client_waits, today(), 'client_pause');
  // Pausa em andamento: interna ou a pedido do cliente
  const pausing = openPause(project.client_waits);
  const pauseKind = pausing?.kind === 'client_pause' ? 'client_pause' : 'pause';
  const waitedTotal = totalWaitDays(project.client_waits, today());

  /** Status escolhido à mão fica até voltar ao automático (null). */
  const setStatus = (status: ProjectStatus | null) => {
    const patch: Partial<Project> = status ? { status, status_manual: true } : { status: autoProjectStatus(tasks), status_manual: false };
    // Obra aqui também é a etapa "Obra" na lista de projetos (e sair de Obra tira a etapa)
    if (status === 'obra') {
      patch.macro_stage = CONSTRUCTION_STAGE;
      // Foi para obra: o cliente já retornou
      if (waiting) patch.client_waits = endWaits(project.client_waits, today());
    } else if (status === 'pausado') patch.macro_stage = pauseKind === 'client_pause' ? CLIENT_PAUSE_STAGE : PAUSED_STAGE;
    else if (status === 'concluido') {
      // Finalizado: a lista mostra "Finalizado" e o período com o cliente (se houver) se encerra
      patch.macro_stage = FINISHED_STAGE;
      if (waiting) patch.client_waits = endWaits(project.client_waits, today());
    }
    // Saiu de Obra, da pausa ou de Finalizado: a lista volta à etapa automática
    else if ([CONSTRUCTION_STAGE, PAUSED_STAGE, CLIENT_PAUSE_STAGE, FINISHED_STAGE].includes(project.macro_stage ?? '')) patch.macro_stage = null;
    // Em pausa: guarda desde quando e em qual etapa o projeto parou (sair da pausa fecha o período)
    const paused = pauseTransition(patch.client_waits ?? project.client_waits, patch.status ?? project.status, phase, today(), pauseKind);
    if (paused) patch.client_waits = paused;
    return updateProject(project.id, patch).catch(toast.error);
  };

  /** A pausa foi (ou não) a pedido do cliente: muda o tipo desde o início e a etapa na lista. */
  const setClientPause = (byClient: boolean) =>
    updateProject(project.id, {
      client_waits: setPauseKind(project.client_waits, byClient ? 'client_pause' : 'pause'),
      macro_stage: byClient ? CLIENT_PAUSE_STAGE : PAUSED_STAGE,
    })
      .then(() => toast.success(byClient ? 'Pausa a pedido do cliente: aparece para ele no portal.' : 'Pausa interna: fica só no sistema.'))
      .catch(toast.error);

  /**
   * O cliente retornou: as tarefas "Aguardando cliente" voltam para Em andamento (fecha o período de
   * cada etapa) e a lista volta à etapa automática (pelas tarefas).
   */
  /** A prefeitura retornou: as tarefas "Aguardando prefeitura" voltam para Em andamento. */
  const cityReturned = async () => {
    try {
      for (const t of cityTasks) await updateTask(t.id, { status: 'doing' });
      if (project.macro_stage === CITY_WAIT_STAGE) await updateProject(project.id, { macro_stage: null });
      toast.success(`${cityTasks.length} ${cityTasks.length === 1 ? 'tarefa voltou' : 'tarefas voltaram'} para Em andamento.`);
    } catch (e) {
      toast.error(e);
    }
  };

  const clientReturned = async () => {
    try {
      for (const t of waitingTasks) await updateTask(t.id, { status: 'doing' });
      const fresh = endListWaits(project.client_waits, today());
      await updateProject(project.id, {
        ...(openWaits(project.client_waits).some((w) => !w.task_id) ? { client_waits: fresh } : {}),
        ...(project.macro_stage === CLIENT_WAIT_STAGE ? { macro_stage: null } : {}),
      });
      toast.success(waitingTasks.length ? `${waitingTasks.length} ${waitingTasks.length === 1 ? 'tarefa voltou' : 'tarefas voltaram'} para Em andamento.` : 'Cliente retornou.');
    } catch (e) {
      toast.error(e);
    }
  };

  const addQuick = async (phaseName: string) => {
    const title = quick[phaseName]?.trim();
    if (!title) return;
    const phaseTasks = tasks.filter((t) => (t.phase || 'Geral') === phaseName).sort(byPosition);
    const last = phaseTasks[phaseTasks.length - 1];
    try {
      await createTask({
        title,
        project_id: project.id,
        phase: phaseName === 'Geral' ? null : phaseName,
        assignee_id: project.manager_id,
        position: last ? last.position + 0.5 : tasks.length,
        start_date: last?.due_date ?? project.start_date,
        due_date: last?.due_date ?? null,
      });
      setQuick((q) => ({ ...q, [phaseName]: '' }));
    } catch (e) {
      toast.error(e);
    }
  };

  const activity = db.activity_log
    .filter((a) => a.entity_id === project.id || (a.entity === 'task' && tasks.some((t) => t.id === a.entity_id)))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 60);

  return (
    <div>
      <BackLink to="/projetos">Projetos</BackLink>
      <PageHeader
        className="md:pt-4"
        eyebrow={[project.code, type?.name, project.site_city].filter(Boolean).join(' · ')}
        title={<ProjectName project={project} />}
        description={
          <>
            {client ? (
              <Link to={`/clientes/${client.id}`} className="hover:text-ink hover:underline hover:decoration-stone-300 hover:underline-offset-4">
                {client.name}
              </Link>
            ) : (
              'Cliente removido'
            )}
            {manager && <> · responsável {manager.name}</>}
          </>
        }
        actions={
          <>
            <div className="w-44">
              <Listbox
                value={project.status}
                onChange={(v) => setStatus(v === AUTO ? null : (v as ProjectStatus))}
                options={[
                  ...PROJECT_STATUS_ORDER.map((s) => ({
                    value: s,
                    label: PROJECT_STATUS[s].label,
                    icon: <span className={cn('h-1.5 w-1.5 shrink-0 rounded-sm', PROJECT_STATUS[s].dot)} />,
                  })),
                  // Definido à mão: volta a seguir as tarefas
                  ...(project.status_manual ? [{ value: AUTO, label: 'Automático (pelas tarefas)' }] : []),
                ]}
                aria-label="Status do projeto"
                className={cn('border-transparent font-medium', st.badge)}
              />
            </div>
            <IconButton label="Editar projeto" onClick={() => setEditing(true)}>
              <Pencil className="h-4 w-4" strokeWidth={1.6} />
            </IconButton>
            {isAdmin && (
              <IconButton label="Excluir projeto" onClick={() => setConfirmDelete(true)} className="hover:text-danger-fg">
                <Trash2 className="h-4 w-4" strokeWidth={1.6} />
              </IconButton>
            )}
            <Button variant="primary" icon={<Plus className="h-4 w-4" strokeWidth={1.6} />} onClick={() => setNewTask({ phase: null })}>
              Tarefa
            </Button>
          </>
        }
      />

      {waiting && (
        <section
          aria-label="Aguardando retorno do cliente"
          data-client-waiting={waitDays(waiting, today())}
          className="mb-6 flex flex-col gap-3 rounded-[2px] border border-warning-line bg-warning-bg px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="flex items-start gap-2.5 text-[14px] text-ink">
            <Hourglass className="mt-0.5 h-5 w-5 shrink-0 text-warning-fg" strokeWidth={1.8} />
            <span>
              Aguardando retorno do cliente <b className="font-semibold text-warning-fg">{sinceLabel(waitDays(waiting, today()))}</b>, analisando{' '}
              <b className="font-medium">{waitingPhases.join(', ')}</b>
              {waitingTasks.length > 0 && (
                <span className="text-muted">
                  {' '}
                  ({waitingTasks.length} {waitingTasks.length === 1 ? 'tarefa' : 'tarefas'})
                </span>
              )}
              .
              {waitedTotal > waitDays(waiting, today()) && (
                <span className="block text-[12.5px] text-muted">No total, o projeto já ficou {waitDaysLabel(waitedTotal)} com o cliente.</span>
              )}
            </span>
          </p>
          <Button size="sm" variant="primary" icon={<CheckCircle2 className="h-4 w-4" strokeWidth={1.6} />} onClick={clientReturned} className="shrink-0">
            Cliente retornou
          </Button>
        </section>
      )}

      {cityWaiting && (
        <section
          aria-label="Aguardando a prefeitura"
          data-city-waiting={waitDays(cityWaiting, today())}
          className="mb-6 flex flex-col gap-3 rounded-[2px] border border-info-line bg-info-bg px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="flex items-start gap-2.5 text-[14px] text-ink">
            <Landmark className="mt-0.5 h-5 w-5 shrink-0 text-info-fg" strokeWidth={1.8} />
            <span>
              Aguardando a prefeitura <b className="font-semibold text-info-fg">{sinceLabel(waitDays(cityWaiting, today()))}</b>, em{' '}
              <b className="font-medium">{cityPhases.join(', ')}</b>
              {cityTasks.length > 0 && (
                <span className="text-muted">
                  {' '}
                  ({cityTasks.length} {cityTasks.length === 1 ? 'tarefa' : 'tarefas'})
                </span>
              )}
              .
            </span>
          </p>
          {cityTasks.length > 0 && (
            <Button size="sm" variant="primary" icon={<CheckCircle2 className="h-4 w-4" strokeWidth={1.6} />} onClick={cityReturned} className="shrink-0">
              Prefeitura retornou
            </Button>
          )}
        </section>
      )}

      {project.status === 'pausado' && pausing && (
        <section
          aria-label="Projeto em pausa"
          data-project-pause={pauseKind}
          className={cn(
            'mb-6 flex flex-col gap-3 rounded-[2px] border px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between',
            pauseKind === 'client_pause' ? 'border-warning-line bg-warning-bg' : 'border-line bg-stone-100',
          )}
        >
          <div className="flex items-start gap-2.5 text-[14px] text-ink">
            <Pause className={cn('mt-0.5 h-5 w-5 shrink-0', pauseKind === 'client_pause' ? 'text-warning-fg' : 'text-stone-600')} strokeWidth={1.8} />
            <div>
              {pauseKind === 'client_pause' ? 'Pausado a pedido do cliente' : 'Projeto em pausa'} <b className="font-semibold">{sinceLabel(waitDays(pausing, today()))}</b>, na etapa{' '}
              <b className="font-medium">{pausing.phase}</b>.
              <Switch
                className="mt-1.5 text-[13px]"
                checked={pauseKind === 'client_pause'}
                onChange={setClientPause}
                label={<span className="text-muted">A pedido do cliente (aparece para ele no portal)</span>}
              />
            </div>
          </div>
          <Button size="sm" variant="primary" icon={<RotateCcw className="h-4 w-4" strokeWidth={1.6} />} onClick={() => setStatus(null)} className="shrink-0">
            Retomar projeto
          </Button>
        </section>
      )}

      {allDone && (
        <section
          aria-label="Todas as tarefas concluídas"
          className="mb-6 flex flex-col gap-3 rounded-[2px] border border-line bg-success-bg px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="flex items-center gap-2.5 text-[14px] text-ink">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-success-fg" strokeWidth={1.8} />
            Todas as tarefas foram concluídas. Como fica o projeto?
          </p>
          <span className="flex shrink-0 gap-2">
            <Button size="sm" icon={<HardHat className="h-4 w-4" strokeWidth={1.6} />} onClick={() => setStatus('obra')}>
              Obra
            </Button>
            <Button size="sm" variant="primary" icon={<CheckCircle2 className="h-4 w-4" strokeWidth={1.6} />} onClick={() => setStatus('concluido')}>
              Finalizado
            </Button>
          </span>
        </section>
      )}

      {/* Trilho de etapas */}
      {phases.length > 0 && (
        <section aria-label="Etapas" className="scrollbar-none -mx-5 overflow-x-auto px-5 md:mx-0 md:px-0">
          <div className="flex min-w-[560px] gap-[3px]">
            {phases.map((p, i) => {
              const state = i < currentIdx ? 'done' : i === currentIdx ? 'current' : 'next';
              return (
                <div key={p} className="min-w-0 flex-1">
                  <div
                    className="h-0.5 rounded-sm"
                    style={{ backgroundColor: state === 'done' ? CSS_COLOR.stone(800) : state === 'current' ? CSS_COLOR.accent : CSS_COLOR.lineStrong }}
                  />
                  <div className={cn('mt-2 truncate pr-2 text-[12px]', state === 'current' ? 'font-medium text-ink' : 'text-faint')} title={p}>
                    {p}
                  </div>
                  {waitedByPhase[p] && (
                    <div
                      className={cn('flex items-center gap-1 truncate pr-2 text-[11.5px] tabular', waitedByPhase[p].open ? 'font-medium text-warning-fg' : 'text-faint')}
                      title={waitedByPhase[p].open ? `Com o cliente ${sinceLabel(waitedByPhase[p].openDays)}` : `Cliente analisou por ${waitDaysLabel(waitedByPhase[p].days)}`}
                    >
                      <Hourglass className="h-3 w-3 shrink-0" strokeWidth={1.8} aria-hidden />
                      cliente: {waitDaysLabel(waitedByPhase[p].days)}
                    </div>
                  )}
                  {cityByPhase[p] && (
                    <div
                      className={cn('flex items-center gap-1 truncate pr-2 text-[11.5px] tabular', cityByPhase[p].open ? 'font-medium text-info-fg' : 'text-faint')}
                      title={cityByPhase[p].open ? `Aguardando a prefeitura ${sinceLabel(cityByPhase[p].openDays)}` : `Aguardou a prefeitura por ${waitDaysLabel(cityByPhase[p].days)}`}
                    >
                      <Landmark className="h-3 w-3 shrink-0" strokeWidth={1.8} aria-hidden />
                      prefeitura: {waitDaysLabel(cityByPhase[p].days)}
                    </div>
                  )}
                  {clientPausedByPhase[p] && (
                    <div
                      className={cn('flex items-center gap-1 truncate pr-2 text-[11.5px] tabular', clientPausedByPhase[p].open ? 'font-medium text-warning-fg' : 'text-faint')}
                      title={clientPausedByPhase[p].open ? `Pausado a pedido do cliente ${sinceLabel(clientPausedByPhase[p].openDays)}` : `Pausado a pedido do cliente por ${waitDaysLabel(clientPausedByPhase[p].days)}`}
                    >
                      <PauseCircle className="h-3 w-3 shrink-0" strokeWidth={1.8} aria-hidden />
                      pausa cliente: {waitDaysLabel(clientPausedByPhase[p].days)}
                    </div>
                  )}
                  {pausedByPhase[p] && (
                    <div
                      className={cn('flex items-center gap-1 truncate pr-2 text-[11.5px] tabular', pausedByPhase[p].open ? 'font-medium text-stone-700' : 'text-faint')}
                      title={pausedByPhase[p].open ? `Em pausa ${sinceLabel(pausedByPhase[p].openDays)}` : `Ficou em pausa por ${waitDaysLabel(pausedByPhase[p].days)}`}
                    >
                      <Pause className="h-3 w-3 shrink-0" strokeWidth={1.8} aria-hidden />
                      pausa: {waitDaysLabel(pausedByPhase[p].days)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <MetricRow
        className="mt-10"
        label="Visão geral"
        items={[
          { label: 'Progresso', value: `${progress}%`, sub: finished ? PROJECT_STATUS[project.status].label : `Etapa: ${phase}` },
          {
            label: 'Prazo de entrega',
            value: project.due_date ? formatDateShort(project.due_date) : '—',
            tone: dueState === 'overdue' ? 'text-danger-fg' : dueState === 'soon' || dueState === 'today' ? 'text-warning-fg' : undefined,
            sub: project.due_date ? (finished ? `início ${formatDate(project.start_date)}` : dueLabel(project.due_date)) : 'sem prazo definido',
          },
          {
            label: 'Tarefas concluídas',
            value: (
              <>
                {tasks.length - open.length}
                <span className="text-faint">/{tasks.length}</span>
              </>
            ),
            sub: overdue.length ? <span className="text-danger-fg">{overdue.length} {overdue.length === 1 ? 'atrasada' : 'atrasadas'}</span> : `${open.length} em aberto`,
          },
          { label: 'Horas registradas', value: formatMinutes(minutes), sub: estimated ? `de ${formatNumber(estimated)}h estimadas` : 'sem estimativa' },
        ]}
      />

      <StopTimePanel project={project} phases={phases} />

      <Tabs<Tab>
        className="mt-12 md:mt-14"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'tasks', label: 'Tarefas', count: tasks.length },
          { id: 'timeline', label: 'Cronograma' },
          { id: 'team', label: 'Equipe e horas', count: people.length },
          { id: 'info', label: 'Informações' },
          { id: 'minutes', label: 'Atas', count: project.meeting_minutes?.length || undefined },
          ...(can('financeiro') ? [{ id: 'finance' as const, label: 'Financeiro' }, { id: 'planned' as const, label: 'Previsto × realizado' }] : []),
          { id: 'activity', label: 'Atividade' },
        ]}
      />

      <div className="mt-6">
        {tab === 'tasks' && (
          <div className="space-y-10">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Switch checked={hideDone} onChange={setHideDone} label={<span className="text-[13px] text-muted">Ocultar concluídas</span>} />
              {tasks.length === 0 && (
                <ActionLink onClick={() => applyTemplates(project.id, project.manager_id).catch(toast.error)}>
                  Gerar tarefas do modelo “{type?.name}”
                </ActionLink>
              )}
              {tasks.length > 0 && can('configuracoes') && <ActionLink onClick={() => setSavingTemplate(true)}>Usar como modelo</ActionLink>}
            </div>
            {tasks.length === 0 && (
              <EmptyState title="Nenhuma tarefa neste projeto" description="Gere as tarefas a partir do modelo ou crie manualmente." className="py-12" />
            )}
            {wide && tasks.length > 0 && (
              <ProjectTasksTable project={project} tasks={tasks} phases={phases} hideDone={hideDone} onOpen={openTask} />
            )}
            {!wide && phases.map((p, i) => {
              const pt = tasks.filter((t) => (t.phase || 'Geral') === p).sort(byPosition);
              const visible = hideDone ? pt.filter((t) => t.status !== 'done') : pt;
              const done = pt.filter((t) => t.status === 'done').length;
              const pMinutes = totalMinutes(db.time_entries.filter((e) => pt.some((t) => t.id === e.task_id)));
              return (
                <section key={p} aria-label={p} className="panel">
                  <div className="flex items-baseline justify-between gap-3 border-b border-hairline pb-2.5">
                    <h3 className="flex min-w-0 items-baseline gap-2">
                      <span className="text-[12.5px] tabular text-faint">{i + 1}.</span>
                      <span className="truncate font-display text-[15px] font-semibold text-ink">{p}</span>
                      <span className={cn('text-[12.5px] tabular', done === pt.length ? 'text-success-fg' : 'text-faint')}>
                        {done}/{pt.length}
                      </span>
                    </h3>
                    <span className="flex shrink-0 items-center gap-3">
                      {pMinutes > 0 && <span className="text-[12.5px] tabular text-faint">{formatMinutes(pMinutes)}</span>}
                      {pt.length > 0 && (
                        <AssigneePicker
                          value={commonAssignee(pt.some((t) => t.status !== 'done') ? pt.filter((t) => t.status !== 'done') : pt)}
                          label={`Responsável pela etapa ${p}`}
                          hint="Vale para as tarefas abertas da etapa."
                          onChange={(id) => {
                            const targets = pt.some((t) => t.status !== 'done') ? pt.filter((t) => t.status !== 'done') : pt;
                            assignTasks(targets.map((t) => t.id), id, `“${p}” (${project.name})`)
                              .then((n) => n && toast.success(`${n} ${n === 1 ? 'tarefa' : 'tarefas'} de ${p} atualizadas.`))
                              .catch(toast.error);
                          }}
                        />
                      )}
                      {canDeletePhase(pt) && <PhaseMenu phase={p} onDelete={() => setDeletingPhase(p)} />}
                    </span>
                  </div>
                  <div className="divide-y divide-hairline-surface [&>div]:px-0 md:[&>div]:px-2">
                    {visible.map((t) => (
                      <TaskRow key={t.id} task={t} onOpen={() => openTask(t.id)} />
                    ))}
                  </div>
                  <form
                    className="flex items-center gap-2 border-t border-hairline-surface py-2 md:px-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      addQuick(p);
                    }}
                  >
                    <Plus className="h-4 w-4 shrink-0 text-faint" strokeWidth={1.6} />
                    <input
                      value={quick[p] ?? ''}
                      onChange={(e) => setQuick((q) => ({ ...q, [p]: e.target.value }))}
                      placeholder={`Adicionar tarefa em ${p}…`}
                      aria-label={`Adicionar tarefa em ${p}`}
                      className="flex-1 rounded-xs bg-transparent py-1.5 text-body outline-none placeholder:text-faint focus-visible:shadow-none"
                    />
                    {quick[p]?.trim() && (
                      <Button size="xs" type="submit" variant="primary">
                        Adicionar
                      </Button>
                    )}
                  </form>
                </section>
              );
            })}
            {phases.length > 0 && <ActionLink onClick={() => setNewTask({ phase: null })}>Nova tarefa em outra etapa</ActionLink>}
            {deletingPhase && (
              <DeletePhaseDialog
                project={project}
                phase={deletingPhase}
                tasks={tasks.filter((t) => (t.phase || 'Geral') === deletingPhase)}
                onClose={() => setDeletingPhase(null)}
              />
            )}
          </div>
        )}

        {tab === 'timeline' && <GanttChart tasks={tasks} profiles={maps.profiles} projectDue={project.due_date} onOpen={openTask} />}

        {tab === 'team' && <TeamTab project={project} tasks={tasks} />}

        {tab === 'info' && <InfoTab project={project} onEditProject={() => setEditing(true)} />}

        {tab === 'minutes' && <ProjectMinutes project={project} phase={phases.includes(phase) ? phase : undefined} clientName={client?.name} />}

        {tab === 'finance' && can('financeiro') && <ProjectFinanceTab project={project} />}

        {tab === 'planned' && can('financeiro') && <PlannedActualTab project={project} />}

        {tab === 'activity' &&
          (activity.length === 0 ? (
            <EmptyState title="Sem atividades registradas" className="py-12" />
          ) : (
            <ol>
              {activity.map((a) => {
                const u = a.user_id ? maps.profiles[a.user_id] : null;
                return (
                  <li key={a.id} className="flex items-start gap-3 border-b border-hairline py-3 text-body">
                    <Avatar user={u} size="sm" />
                    <div className="min-w-0">
                      <span className="text-ink">{u?.name.split(' ')[0] ?? 'Sistema'}</span> <span className="text-muted">{a.description}</span>
                      <div className="text-[12.5px] text-faint" title={formatDateTime(a.created_at)}>
                        {formatRelative(a.created_at)}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          ))}
      </div>

      {editing && <EditProjectModal project={project} onClose={() => setEditing(false)} />}
      {newTask && (
        <TaskFormModal
          onClose={() => setNewTask(null)}
          defaults={{ project_id: project.id, phase: newTask.phase, assignee_id: project.manager_id, start_date: today() }}
        />
      )}
      {savingTemplate && <SaveAsTemplateModal project={project} tasks={tasks} onClose={() => setSavingTemplate(false)} />}
      {confirmDelete && (
        <ConfirmDialog
          title="Excluir projeto"
          danger
          confirmLabel="Excluir definitivamente"
          message={
            <>
              Excluir <b>{project.name}</b> e todas as suas {tasks.length} tarefas, horas e comentários? Esta ação não pode ser desfeita.
            </>
          }
          onClose={() => setConfirmDelete(false)}
          onConfirm={async () => {
            await deleteProject(project.id);
            toast.success('Projeto excluído.');
            navigate('/projetos');
          }}
        />
      )}
    </div>
  );
}

function TeamTab({ project, tasks }: { project: Project; tasks: Task[] }) {
  const { db, maps, updateProject } = useData();
  const toast = useToast();
  const rows = useMemo(() => {
    const ids = new Set<string>([...project.member_ids, ...(project.manager_id ? [project.manager_id] : [])]);
    tasks.forEach((t) => t.assignee_id && ids.add(t.assignee_id));
    const taskIds = new Set(tasks.map((t) => t.id));
    const entries = db.time_entries.filter((e) => taskIds.has(e.task_id));
    entries.forEach((e) => ids.add(e.user_id));
    return [...ids]
      .map((id) => {
        const mine = tasks.filter((t) => t.assignee_id === id);
        return {
          user: maps.profiles[id],
          open: mine.filter((t) => t.status !== 'done').length,
          done: mine.filter((t) => t.status === 'done').length,
          overdue: mine.filter((t) => t.status !== 'done' && t.due_date && t.due_date < today()).length,
          minutes: totalMinutes(entries.filter((e) => e.user_id === id)),
        };
      })
      .filter((r) => r.user)
      .sort((a, b) => b.minutes - a.minutes);
  }, [project, tasks, db.time_entries, maps.profiles]);
  const maxMin = Math.max(1, ...rows.map((r) => r.minutes));

  return (
    <div className="grid gap-12 lg:grid-cols-[1fr_300px] lg:gap-16">
      <section aria-label="Pessoas e horas">
        <div className="hidden grid-cols-[minmax(0,1fr)_64px_64px_64px_minmax(0,1fr)] gap-6 border-b border-hairline pb-2.5 text-[12.5px] text-faint md:grid">
          <span>Pessoa</span>
          <span className="text-right">Abertas</span>
          <span className="text-right">Feitas</span>
          <span className="text-right">Atrasadas</span>
          <span>Horas</span>
        </div>
        {rows.length === 0 && <p className="py-6 text-[13px] text-faint">Ninguém ligado a este projeto ainda.</p>}
        <ul>
          {rows.map((r) => (
            <li
              key={r.user.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 border-b border-hairline py-3.5 md:grid-cols-[minmax(0,1fr)_64px_64px_64px_minmax(0,1fr)]"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Avatar user={r.user} size="sm" />
                <div className="min-w-0">
                  <div className="truncate text-body text-ink">{r.user.name}</div>
                  <div className="truncate text-[12.5px] text-faint">{r.user.id === project.manager_id ? 'Responsável pelo projeto' : r.user.job_title}</div>
                </div>
              </div>
              <span className="hidden text-right text-[13px] tabular text-muted md:block">{r.open}</span>
              <span className="hidden text-right text-[13px] tabular text-muted md:block">{r.done}</span>
              <span className={cn('hidden text-right text-[13px] tabular md:block', r.overdue ? 'text-danger-fg' : 'text-faint')}>{r.overdue}</span>
              <div className="flex items-center gap-3">
                <div className="h-0.5 flex-1 overflow-hidden rounded-sm bg-hairline max-md:w-16">
                  <div className="h-full rounded-sm bg-brand-500" style={{ width: `${(r.minutes / maxMin) * 100}%` }} />
                </div>
                <span className="w-16 text-right text-[13px] tabular text-muted">{formatMinutes(r.minutes)}</span>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <aside className="space-y-6">
        <Field label="Responsável pelo projeto">
          <UserSelect users={db.profiles} value={project.manager_id} onChange={(id) => updateProject(project.id, { manager_id: id }).catch(toast.error)} />
        </Field>
        <Field label="Equipe do projeto">
          <MemberPicker users={db.profiles} value={project.member_ids} onChange={(ids) => updateProject(project.id, { member_ids: ids }).catch(toast.error)} />
        </Field>
      </aside>
    </div>
  );
}

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-t border-hairline py-3">
      <dt className="text-[12.5px] text-faint">{label}</dt>
      <dd className="mt-0.5 text-body text-ink">{children}</dd>
    </div>
  );
}

function InfoTab({ project, onEditProject }: { project: Project; onEditProject: () => void }) {
  const { maps, me, isAdmin, updateProject, closeDeal, can } = useData();
  const toast = useToast();
  const client = maps.clients[project.client_id];
  // Oportunidade que originou o projeto (forma de pagamento do contrato)
  const lead = project.lead_id ? maps.leads[project.lead_id] : null;
  const [editingClient, setEditingClient] = useState(false);
  const [editingPlan, setEditingPlan] = useState(false);
  const [notes, setNotes] = useState(project.notes ?? '');
  const [link, setLink] = useState({ label: '', url: '' });

  const addLink = async () => {
    if (!link.url.trim()) return;
    const url = /^https?:\/\//.test(link.url) ? link.url.trim() : `https://${link.url.trim()}`;
    await updateProject(project.id, { links: [...(project.links ?? []), { id: uid(), label: link.label.trim() || url, url }] }).catch(toast.error);
    setLink({ label: '', url: '' });
  };

  return (
    <div className="grid gap-12 lg:grid-cols-3 lg:gap-12">
      <section aria-labelledby="info-projeto" className="panel">
        <SectionHeader id="info-projeto" title="Projeto" aside={<ActionLink onClick={onEditProject}>Editar</ActionLink>} />
        <dl>
          <InfoRow label="Área">{project.area_m2 ? `${formatNumber(project.area_m2)} m²` : '—'}</InfoRow>
          <InfoRow label="Início">{formatDate(project.start_date)}</InfoRow>
          <InfoRow label="Endereço da obra">
            {project.site_address || '—'}
            {project.site_city ? ` · ${project.site_city}` : ''}
          </InfoRow>
          <InfoRow label="Escopo">
            <span className="whitespace-pre-wrap text-stone-700">{project.description || '—'}</span>
          </InfoRow>
          {project.completed_at && <InfoRow label="Concluído em">{formatDateTime(project.completed_at)}</InfoRow>}
        </dl>
      </section>
      <section aria-labelledby="info-cliente" className="panel">
        <SectionHeader
          id="info-cliente"
          title="Cliente"
          aside={
            client && (
              <span className="flex items-center gap-4">
                <ActionLink to={`/clientes/${client.id}`} muted>
                  Abrir
                </ActionLink>
                <ActionLink onClick={() => setEditingClient(true)}>Editar</ActionLink>
              </span>
            )
          }
        />
        {client ? (
          <dl>
            <InfoRow label="Nome">{client.name}</InfoRow>
            <InfoRow label="CPF / CNPJ">{client.document || '—'}</InfoRow>
            <InfoRow label="Telefone">{client.phone}</InfoRow>
            <InfoRow label="E-mail">
              <span className="break-all">{client.email}</span>
            </InfoRow>
            <InfoRow label="Endereço">
              {client.street}, {client.number}
              {client.complement ? ` - ${client.complement}` : ''}
              <span className="block text-[13px] text-muted">
                {client.neighborhood} · {client.city}/{client.state} · {client.cep}
              </span>
            </InfoRow>
          </dl>
        ) : (
          <p className="text-[13px] text-faint">Cliente não encontrado.</p>
        )}
      </section>
      <ClientFilesSection project={project} client={client} />
      {lead && (can('comercial') || can('financeiro')) && (
        <section aria-labelledby="info-contrato" className="panel">
          <SectionHeader
            id="info-contrato"
            title="Contrato"
            aside={<ActionLink onClick={() => setEditingPlan(true)}>{lead.payment_plan ? 'Editar' : 'Definir'}</ActionLink>}
          />
          {lead.payment_plan ? (
            <dl>
              <InfoRow label="Valor fechado">{formatMoney(lead.payment_plan.total)}</InfoRow>
              <InfoRow label="Forma de pagamento">{planSummary(lead.payment_plan.rows)}</InfoRow>
              {lead.payment_plan.rows.map((r, i) => (
                <InfoRow key={i} label={r.label || `Parcela ${i + 1}`}>
                  <span className="tabular">
                    {formatMoney(r.value ?? (lead.payment_plan!.total * (Number(r.percent) || 0)) / 100)} · {Number(r.percent).toLocaleString('pt-BR')}% ·{' '}
                    {formatDate(r.due_date)}
                  </span>
                </InfoRow>
              ))}
            </dl>
          ) : (
            <p className="text-[13px] text-faint">Forma de pagamento ainda não definida.</p>
          )}
        </section>
      )}
      <FilesSection
        id="info-documentos"
        title="Documentos"
        className="panel"
        files={project.attachments ?? []}
        folder={`projetos/${project.id}`}
        onChange={(next) => updateProject(project.id, { attachments: next })}
        canRemove={(f) => isAdmin || !f.uploaded_by || f.uploaded_by === me.id}
        empty="Contrato assinado, plantas, memoriais… Anexe ou arraste o arquivo para cá."
        inputLabel="Anexar documento ao projeto"
        heading={(action) => (
          <>
            <SectionHeader id="info-documentos" title={`Documentos${project.attachments?.length ? ` · ${project.attachments.length}` : ''}`} aside={action} />
            <p className="-mt-1 mb-3 flex items-center gap-1.5 text-[12.5px] text-faint" data-documents-portal-note>
              <Eye className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
              {client?.portal_enabled && client.portal_token ? 'Tudo o que for anexado aqui aparece para o cliente no portal.' : 'Aparece para o cliente quando ele tiver acesso ao portal.'}
            </p>
            {client?.portal_enabled && <PortalOutdatedNotice className="mb-3" />}
          </>
        )}
      />
      <section aria-labelledby="info-links" className="panel">
        <SectionHeader id="info-links" title="Links" />
        <ul>
          {(project.links ?? []).map((l) => (
            <li key={l.id} className="group flex items-center gap-2 border-t border-hairline py-3 text-body">
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-faint" strokeWidth={1.8} />
              <a href={l.url} target="_blank" rel="noreferrer" className="flex-1 truncate text-accent-fg hover:underline">
                {l.label}
              </a>
              <button
                type="button"
                onClick={() => updateProject(project.id, { links: project.links.filter((x) => x.id !== l.id) }).catch(toast.error)}
                className="rounded-xs text-faint opacity-0 hover:text-danger-fg focus-visible:opacity-100 group-hover:opacity-100"
                aria-label={`Remover ${l.label}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
          {(project.links ?? []).length === 0 && <li className="border-t border-hairline py-3 text-[13px] text-faint">Pasta do Drive, pranchas, contrato, fotos da obra…</li>}
        </ul>
        <div className="mt-3 space-y-2">
          <Input value={link.label} onChange={(e) => setLink({ ...link, label: e.target.value })} placeholder="Nome (ex.: Pasta no Drive)" className="h-8" />
          <div className="flex gap-2">
            <Input value={link.url} onChange={(e) => setLink({ ...link, url: e.target.value })} placeholder="https://…" className="h-8" />
            <Button size="sm" onClick={addLink} disabled={!link.url.trim()}>
              Adicionar
            </Button>
          </div>
        </div>
      </section>
      <section aria-labelledby="info-notas" className="panel lg:col-span-3">
        <SectionHeader id="info-notas" title="Anotações" aside={<span className="text-[12.5px] text-faint">salva ao sair do campo</span>} />
        <Textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={() =>
            (notes || null) !== project.notes &&
            updateProject(project.id, { notes: notes || null })
              .then(() => toast.success('Anotações salvas.'))
              .catch(toast.error)
          }
          rows={6}
          placeholder="Decisões do cliente, pendências, observações de obra…"
        />
      </section>
      {editingClient && client && <ClientEditModal client={client} onClose={() => setEditingClient(false)} />}
      {editingPlan && lead && (
        <WonDealModal
          lead={lead}
          mode="edit"
          onClose={() => setEditingPlan(false)}
          onSubmit={async (plan, launch, paidBefore) => {
            if (!plan) return;
            const n = await closeDeal(lead.id, plan, launch, true, paidBefore);
            toast.success(n > 0 ? `Contrato salvo e ${n} ${n === 1 ? 'parcela atualizada' : 'parcelas atualizadas'} no Financeiro.` : 'Contrato salvo.');
          }}
        />
      )}
    </div>
  );
}

/** Nome do projeto no título: clicar para renomear (Enter salva, Esc cancela). */
function ProjectName({ project }: { project: Project }) {
  const { updateProject } = useData();
  const toast = useToast();
  const [value, setValue] = useState<string | null>(null);
  const done = useRef(false);

  if (value === null)
    return (
      <button
        type="button"
        onClick={() => {
          done.current = false;
          setValue(project.name);
        }}
        className="group inline-flex max-w-full items-center gap-2 text-left"
        title="Clique para renomear"
        aria-label={`Renomear projeto ${project.name}`}
      >
        <span className="min-w-0 break-words">{project.name}</span>
        <Pencil className="h-4 w-4 shrink-0 text-faint opacity-50 transition-opacity group-hover:opacity-100" strokeWidth={1.6} />
      </button>
    );

  const finish = async (save: boolean) => {
    if (done.current) return;
    done.current = true;
    const name = value.trim();
    setValue(null);
    if (!save || !name || name === project.name) return;
    try {
      await updateProject(project.id, { name });
      toast.success(`Projeto renomeado para ${name}.`);
    } catch (e) {
      toast.error(e);
    }
  };

  return (
    <input
      autoFocus
      value={value}
      aria-label="Nome do projeto"
      onChange={(e) => setValue(e.target.value.toUpperCase())}
      onFocus={(e) => e.target.select()}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          finish(true);
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          finish(false);
        }
      }}
      className="w-full max-w-[640px] rounded-[2px] border border-line-strong bg-surface px-2 py-0.5 font-display text-[inherit] font-semibold leading-[inherit] tracking-[inherit] text-ink outline-none focus:border-ink"
    />
  );
}

function EditProjectModal({ project, onClose }: { project: Project; onClose: () => void }) {
  const { db, updateProject } = useData();
  const toast = useToast();
  const [v, setV] = useState(project);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Project>(k: K, value: Project[K]) => setV((p) => ({ ...p, [k]: value }));
  const save = async () => {
    if (!v.name.trim()) return toast.error('Informe o nome do projeto.');
    setBusy(true);
    try {
      // Mudou para Em pausa (ou saiu dela): abre ou fecha o período de pausa na etapa atual
      const paused =
        v.status !== project.status
          ? pauseTransition(
              project.client_waits,
              v.status,
              projectCurrentPhase(project, db.tasks.filter((t) => t.project_id === project.id)),
              today(),
              openPause(project.client_waits)?.kind === 'client_pause' ? 'client_pause' : 'pause',
            )
          : null;
      await updateProject(project.id, {
        name: v.name.trim(), client_id: v.client_id, project_type_id: v.project_type_id, status: v.status,
        ...(v.status !== project.status ? { status_manual: true } : {}),
        ...(paused ? { client_waits: paused } : {}),
        manager_id: v.manager_id, member_ids: v.member_ids, start_date: v.start_date, due_date: v.due_date,
        area_m2: v.area_m2, site_address: v.site_address, site_city: v.site_city, description: v.description,
      });
      toast.success('Projeto atualizado.');
      onClose();
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Editar projeto"
      onClose={onClose}
      size="lg"
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" loading={busy} onClick={save}>Salvar</Button></>}
    >
      <div className="grid gap-4 sm:grid-cols-6">
        <Field label="Nome" className="sm:col-span-3"><Input value={v.name} onChange={(e) => set('name', e.target.value.toUpperCase())} /></Field>
        <Field label="Cliente" className="sm:col-span-3">
          <Select value={v.client_id} onChange={(e) => set('client_id', e.target.value)}>
            {db.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="Tipo de projeto" className="sm:col-span-3" hint="Mudar o tipo não recria as tarefas existentes.">
          <Select value={v.project_type_id} onChange={(e) => set('project_type_id', e.target.value)}>
            {db.project_types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </Field>
        <Field label="Status" className="sm:col-span-3">
          <Select value={v.status} onChange={(e) => set('status', e.target.value as ProjectStatus)}>
            {PROJECT_STATUS_ORDER.map((s) => <option key={s} value={s}>{PROJECT_STATUS[s].label}</option>)}
          </Select>
        </Field>
        <Field label="Início" className="sm:col-span-2"><Input type="date" value={v.start_date} onChange={(e) => set('start_date', e.target.value)} /></Field>
        <Field label="Prazo de entrega" className="sm:col-span-2"><Input type="date" value={v.due_date ?? ''} onChange={(e) => set('due_date', e.target.value || null)} /></Field>
        <Field label="Área (m²)" className="sm:col-span-2"><Input type="number" value={v.area_m2 ?? ''} onChange={(e) => set('area_m2', e.target.value ? Number(e.target.value) : null)} /></Field>
        <Field label="Endereço da obra" className="sm:col-span-4"><Input value={v.site_address ?? ''} onChange={(e) => set('site_address', e.target.value || null)} /></Field>
        <Field label="Cidade" className="sm:col-span-2"><Input value={v.site_city ?? ''} onChange={(e) => set('site_city', e.target.value || null)} /></Field>
        <Field label="Responsável" className="sm:col-span-6"><UserSelect users={db.profiles} value={v.manager_id} onChange={(id) => set('manager_id', id)} /></Field>
        <Field label="Equipe" className="sm:col-span-6"><MemberPicker users={db.profiles} value={v.member_ids} onChange={(ids) => set('member_ids', ids)} /></Field>
        <Field label="Escopo" className="sm:col-span-6"><Textarea value={v.description ?? ''} onChange={(e) => set('description', e.target.value || null)} /></Field>
      </div>
      <p className="mt-4 text-xs text-stone-500"><Badge>Dica</Badge> Para alterar datas de tarefas específicas, abra a tarefa na aba Tarefas ou no Cronograma.</p>
    </Modal>
  );
}
