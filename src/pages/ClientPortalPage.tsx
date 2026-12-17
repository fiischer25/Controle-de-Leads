// Portal do cliente (/portal/:token): página pública, sem login, só leitura. Mostra os projetos do
// cliente dono do link: visão geral (andamento, etapas, próximos passos), cronograma com início e
// fim de cada etapa, atas das reuniões, o botão da pasta de arquivos (OneDrive) e, se o escritório
// deixar, as parcelas e pagamentos.

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { entryTitle } from '../lib/finance';
import { useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, Download, ExternalLink, FileText, FolderOpen, Hourglass, Image as ImageIcon, Lock, PauseCircle } from 'lucide-react';
import { backend } from '../lib/backend';
import { useBranding } from '../context/BrandingContext';
import { useToast } from '../context/ToastContext';
import { formatBytes, openTeamFile } from '../lib/teamFiles';
import {
  documentKind,
  portalView,
  upcomingPhases,
  type PortalData,
  type PortalDocument,
  type PortalFinance,
  type PortalMinute,
  type PortalPhase,
  type PortalProject,
  type PortalSchedule,
} from '../lib/clientPortal';
import { daysLabel, sinceLabel } from '../lib/clientWait';
import { cn, formatDate, formatMoney, parseDate, today } from '../lib/utils';
import { AirosWordmark } from '../components/layout/AirosLogo';
import { Spinner } from '../components/ui';

type State = { status: 'loading' } | { status: 'ok'; data: PortalData; at: Date } | { status: 'invalid' } | { status: 'error'; message: string };
type Tab = 'visao' | 'cronograma' | 'atas' | 'pagamentos';

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MONTHS_FULL = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
/** "16/10" */
const dm = (key: string | null) => (key ? `${key.slice(8, 10)}/${key.slice(5, 7)}` : '—');
/** "16 de outubro de 2026" */
const longDate = (key: string) => {
  const d = parseDate(key);
  return `${d.getDate()} de ${MONTHS_FULL[d.getMonth()]} de ${d.getFullYear()}`;
};
const dayCount = (n: number) => `${n} ${n === 1 ? 'dia' : 'dias'}`;

export default function ClientPortalPage() {
  const { token = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const { office_name, setBranding } = useBranding();
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let alive = true;
    backend
      .clientPortal(token)
      .then((data) => {
        if (!alive) return;
        if (!data) return setState({ status: 'invalid' });
        if (data.office) setBranding({ office_name: data.office.office_name || office_name, logo_url: data.office.logo_url ?? null });
        setState({ status: 'ok', data, at: new Date() });
      })
      .catch((e: unknown) => alive && setState({ status: 'error', message: e instanceof Error ? e.message : String(e) }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const view = useMemo(() => (state.status === 'ok' ? portalView(state.data, today()) : null), [state]);
  const project = view ? (view.projects.find((p) => p.id === params.get('projeto')) ?? view.projects[0] ?? null) : null;

  const tabs: Array<{ id: Tab; label: string; count?: number }> = project
    ? [
        { id: 'visao', label: 'Visão geral' },
        ...(project.schedule ? [{ id: 'cronograma' as const, label: 'Cronograma' }] : []),
        { id: 'atas', label: 'Atas e documentos', count: project.minutes.length + project.documents.length || undefined },
        ...(view?.finance ? [{ id: 'pagamentos' as const, label: 'Pagamentos' }] : []),
      ]
    : [];
  const asked = params.get('aba') as Tab | null;
  const tab: Tab = tabs.some((t) => t.id === asked) ? asked! : 'visao';
  const go = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
    window.scrollTo({ top: 0 });
  };

  if (state.status === 'loading') {
    return (
      <Shell>
        <div className="flex justify-center py-32">
          <Spinner />
        </div>
      </Shell>
    );
  }
  if (state.status !== 'ok' || !view) {
    return (
      <Shell>
        <div className="mx-auto max-w-5xl px-4 py-16 md:px-8">
          <div className="panel mx-auto max-w-md py-12 text-center" data-portal-invalid>
            <span className="mx-auto mb-4 flex h-10 w-10 items-center justify-center rounded-[2px] bg-stone-100 text-stone-600">
              <Lock className="h-5 w-5" strokeWidth={1.6} />
            </span>
            <h1 className="font-display text-[20px] font-semibold">Link indisponível</h1>
            <p className="mx-auto mt-2 max-w-sm text-body text-muted">
              {state.status === 'error' ? state.message : 'Este link foi desativado ou não existe mais. Peça um novo link ao escritório.'}
            </p>
          </div>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      {/* Faixa escura da marca: projeto, números principais e a pasta de arquivos */}
      <section className="bg-[#232323] text-[#E6DACF]" data-portal-hero>
        <div className="mx-auto max-w-5xl px-4 pb-8 pt-10 md:px-8 md:pb-10 md:pt-14">
          <p className="text-[13px] text-[#E6DACF]/70">
            Olá, <span data-portal-greeting>{view.firstName}</span>
          </p>
          {view.projects.length > 1 && (
            <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Projetos">
              {view.projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={p.id === project?.id}
                  onClick={() => go({ projeto: p.id, aba: null })}
                  className={cn(
                    'rounded-[2px] border px-3 py-1.5 text-[13px] transition-colors',
                    p.id === project?.id ? 'border-[#E6DACF] bg-[#E6DACF] text-[#232323]' : 'border-white/15 text-[#E6DACF]/80 hover:border-white/40',
                  )}
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}
          {!project ? (
            <h1 className="mt-3 font-display text-[30px] font-semibold leading-tight tracking-[-0.02em] text-white md:text-[42px]">Seu projeto está sendo preparado</h1>
          ) : (
            <Hero project={project} />
          )}
        </div>
      </section>

      {project && (
        <>
          <nav className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur" aria-label="Seções">
            <div className="mx-auto flex max-w-5xl gap-6 overflow-x-auto px-4 md:gap-8 md:px-8" role="tablist">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  onClick={() => go({ aba: t.id === 'visao' ? null : t.id })}
                  className={cn(
                    'relative flex h-12 shrink-0 items-center gap-1.5 whitespace-nowrap text-[14px] transition-colors',
                    tab === t.id ? 'font-semibold text-ink after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-ink' : 'text-muted hover:text-ink',
                  )}
                >
                  {t.label}
                  {t.count !== undefined && <span className="text-[12px] font-normal tabular text-faint">{t.count}</span>}
                </button>
              ))}
            </div>
          </nav>

          <main className="mx-auto max-w-5xl px-4 pb-16 pt-8 md:px-8 md:pt-10" data-portal-project={project.name} data-portal-tab={tab}>
            {project.waiting && <WaitingNotice project={project} />}
            {project.clientPause && (
              <div className="mb-8 flex gap-3 rounded-[2px] border border-warning-line bg-warning-bg px-4 py-3.5 text-warning-fg" data-portal-client-pause={project.clientPause.days}>
                <PauseCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.8} />
                <div className="text-[13.5px] leading-relaxed">
                  <b className="font-semibold">Projeto pausado a seu pedido</b> na etapa {project.clientPause.phase} ({sinceLabel(project.clientPause.days)}).
                  <span className="block text-[13px] opacity-90">Quando quiser retomar, é só falar com a gente.</span>
                </div>
              </div>
            )}
            {tab === 'visao' && <Overview project={project} finance={view.finance} onTab={(t) => go({ aba: t })} />}
            {tab === 'cronograma' && project.schedule && <ScheduleCard schedule={project.schedule} analysis={project.analysis.rows} city={project.cityWait.rows} />}
            {tab === 'atas' && (
              <div className="space-y-10">
                <Documents documents={project.documents} />
                <Minutes minutes={project.minutes} />
              </div>
            )}
            {tab === 'pagamentos' && view.finance && <FinanceCard finance={view.finance} />}
          </main>
        </>
      )}

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-[12.5px] text-faint md:px-8">
          <span>
            Atualizado em {formatDate(today())} às {state.at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · Este link é pessoal: não compartilhe.
          </span>
          <span>{office_name}</span>
        </div>
      </footer>
    </Shell>
  );
}

/** Página com o topo da marca. */
function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-canvas text-ink" data-client-portal>
      <header className="border-b border-white/10 bg-[#232323]">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 md:px-8">
          <PortalLogo />
          <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-[#E6DACF]/60">Portal do cliente</span>
        </div>
      </header>
      {children}
    </div>
  );
}

function PortalLogo() {
  const { logo_url, office_name } = useBranding();
  if (logo_url) return <img src={logo_url} alt={office_name} className="h-8 max-w-[160px] object-contain object-left brightness-0 invert" />;
  if (/airos/i.test(office_name)) return <AirosWordmark title={office_name} className="block h-6 w-auto text-[#E6DACF] md:h-7" />;
  return <span className="font-display text-[15px] font-bold uppercase tracking-[0.36em] text-[#E6DACF]">{office_name}</span>;
}

function Hero({ project: p }: { project: PortalProject }) {
  const current = p.phases.findIndex((x) => x.state === 'current');
  const dueSub = p.finished ? 'Projeto entregue' : p.daysLeft == null ? '' : p.daysLeft > 0 ? `faltam ${dayCount(p.daysLeft)}` : p.daysLeft === 0 ? 'é hoje' : '';
  return (
    <>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <div className="min-w-0">
          <h1 className="font-display text-[32px] font-semibold leading-[1.05] tracking-[-0.025em] text-white md:text-[46px]">{p.name}</h1>
          <p className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13.5px] text-[#E6DACF]/70">
            {[p.type, p.city].some(Boolean) && <span>{[p.type, p.city].filter(Boolean).join(' · ')}</span>}
            <span
              data-portal-status={p.status}
              className={cn('rounded-[2px] px-2 py-0.5 text-[12px] font-medium', p.finished ? 'bg-[#E6DACF] text-[#232323]' : 'border border-[#E6DACF]/30 text-[#E6DACF]')}
            >
              {p.statusLabel}
            </span>
          </p>
        </div>
        {p.filesUrl && (
          <a
            href={p.filesUrl}
            target="_blank"
            rel="noreferrer"
            data-portal-files
            className="flex h-12 w-full items-center justify-center gap-2.5 rounded-[2px] bg-[#E6DACF] px-5 text-[15px] font-semibold text-[#232323] transition-colors hover:bg-white sm:w-auto"
          >
            <FolderOpen className="h-[18px] w-[18px]" strokeWidth={1.8} />
            Abrir arquivos do projeto
            <ExternalLink className="h-3.5 w-3.5 opacity-60" strokeWidth={1.8} />
          </a>
        )}
      </div>

      {/* Andamento por etapa: um traço por etapa */}
      <div className="mt-9">
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-[12px] uppercase tracking-[0.12em] text-[#E6DACF]/60">Andamento</span>
          <span className="font-display text-[22px] font-semibold tabular text-white" data-portal-progress>
            {p.progress}%
          </span>
        </div>
        <div className="mt-2.5 flex gap-[3px]" aria-hidden>
          {(p.phases.length ? p.phases : [{ name: '', state: p.finished ? 'done' : 'next' } as PortalPhase]).map((ph, i) => (
            <span
              key={ph.name || i}
              title={ph.name}
              className={cn('h-1.5 flex-1', ph.state === 'done' ? 'bg-[#E6DACF]' : ph.state === 'current' ? 'bg-[#E6DACF]/45' : 'bg-white/10')}
            />
          ))}
        </div>
        {current >= 0 && (
          <div className="mt-2 text-[12.5px] text-[#E6DACF]/60">
            Etapa {current + 1} de {p.phases.length}
          </div>
        )}
      </div>

      <dl className="mt-8 grid grid-cols-2 border-t border-white/10 md:grid-cols-4">
        <Stat label="Etapa atual">
          <span data-portal-stage>{p.finished ? 'Finalizado' : p.stage}</span>
        </Stat>
        <Stat label="Início">{formatDate(p.start)}</Stat>
        <Stat label={p.finished ? 'Entrega' : 'Entrega prevista'} sub={dueSub}>
          {p.due ? formatDate(p.due) : 'A definir'}
        </Stat>
        <Stat label="Etapas concluídas">
          {p.phases.filter((x) => x.state === 'done').length} de {p.phases.length || '—'}
        </Stat>
      </dl>
    </>
  );
}

function Stat({ label, sub, children }: { label: string; sub?: string; children: ReactNode }) {
  return (
    <div className="min-w-0 border-b border-white/10 py-4 pr-4 md:border-b-0 md:border-r md:pl-5 md:first:pl-0 md:last:border-r-0">
      <dt className="text-[11.5px] uppercase tracking-[0.1em] text-[#E6DACF]/55">{label}</dt>
      <dd className="mt-1.5 break-words text-[15px] font-medium leading-snug text-white">{children}</dd>
      {sub && <dd className="mt-0.5 text-[12.5px] text-[#E6DACF]/60">{sub}</dd>}
    </div>
  );
}

function WaitingNotice({ project: p }: { project: PortalProject }) {
  if (!p.waiting) return null;
  return (
    <div className="mb-8 flex gap-3 rounded-[2px] border border-warning-line bg-warning-bg px-4 py-3.5 text-warning-fg" data-portal-waiting={p.waiting.days}>
      <Hourglass className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.8} />
      <div className="text-[13.5px] leading-relaxed">
        <b className="font-semibold">Aguardando seu retorno</b> sobre {p.waiting.phase} ({sinceLabel(p.waiting.days)}).
        <span className="block text-[13px] opacity-90">Assim que você nos responder, seguimos com o projeto.</span>
      </div>
    </div>
  );
}

function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-4 flex items-baseline justify-between gap-4">
      <h2 className="font-display text-[19px] font-semibold tracking-[-0.01em]">{children}</h2>
      {aside}
    </div>
  );
}

function LinkButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1 text-[13px] font-medium text-ink underline-offset-4 hover:underline">
      {children}
      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.8} />
    </button>
  );
}

function Overview({ project: p, finance, onTab }: { project: PortalProject; finance: PortalFinance | null; onTab: (t: Tab) => void }) {
  const next = upcomingPhases(p.phases, 3);
  const lastMinute = p.minutes[0];
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_330px] lg:gap-10">
      <section className="panel self-start !pb-3" aria-label="Etapas do projeto">
        <SectionTitle aside={p.schedule && <LinkButton onClick={() => onTab('cronograma')}>Ver cronograma</LinkButton>}>Etapas do projeto</SectionTitle>
        {p.phases.length === 0 ? (
          <p className="border-t border-hairline py-6 text-body text-muted">As etapas aparecem aqui assim que o cronograma for montado.</p>
        ) : (
          <ol>
            {p.phases.map((ph, i) => (
              <PhaseRow
                key={ph.name}
                index={i + 1}
                phase={ph}
                analysis={p.analysis.rows.find((r) => r.phase === ph.name) ?? null}
                city={p.cityWait.rows.find((r) => r.phase === ph.name) ?? null}
              />
            ))}
          </ol>
        )}
      </section>

      <aside className="space-y-6">
        {!p.finished && next.length > 0 && (
          <section className="panel !pb-3" aria-label="Próximos passos">
            <SectionTitle>Próximos passos</SectionTitle>
            <ol>
              {next.map((ph) => (
                <li key={ph.name} className="border-t border-hairline py-3">
                  <div className="flex items-center gap-2 text-body font-medium">
                    {ph.state === 'current' && <span className="h-1.5 w-1.5 shrink-0 bg-brand-600" aria-hidden />}
                    {ph.name}
                  </div>
                  <div className="mt-0.5 text-[12.5px] tabular text-faint">
                    {ph.start || ph.end ? `${dm(ph.start ?? ph.end)} a ${dm(ph.end ?? ph.start)}` : 'Datas a definir'}
                    {ph.days ? ` · ${dayCount(ph.days)}` : ''}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        {p.analysis.total > 0 && <AnalysisCard project={p} />}
        {p.cityWait.total > 0 && <CityCard project={p} />}

        <section className="panel !pb-4" aria-label="Última reunião">
          <SectionTitle aside={p.minutes.length > 0 && <LinkButton onClick={() => onTab('atas')}>Todas as atas</LinkButton>}>Última reunião</SectionTitle>
          {lastMinute ? (
            <div className="border-t border-hairline pt-3">
              <div className="text-[12.5px] text-faint">{longDate(lastMinute.date)}</div>
              <div className="mt-0.5 text-body font-semibold">{lastMinute.title}</div>
              {(lastMinute.decisions || lastMinute.topics) && (
                <p className="mt-2 line-clamp-4 whitespace-pre-wrap text-[13px] leading-relaxed text-stone-700">{lastMinute.decisions || lastMinute.topics}</p>
              )}
            </div>
          ) : (
            <p className="border-t border-hairline pt-3 text-[13px] text-muted">As atas das reuniões aparecem aqui.</p>
          )}
        </section>

        {p.documents.length > 0 && (
          <section className="panel !pb-3" aria-label="Documentos recentes">
            <SectionTitle aside={<LinkButton onClick={() => onTab('atas')}>Todos</LinkButton>}>Documentos</SectionTitle>
            <ul>
              {p.documents.slice(0, 3).map((d) => (
                <DocumentRow key={d.id} doc={d} compact />
              ))}
            </ul>
          </section>
        )}

        {finance?.next && (
          <section className="panel !pb-4" aria-label="Próximo pagamento">
            <SectionTitle aside={<LinkButton onClick={() => onTab('pagamentos')}>Pagamentos</LinkButton>}>Próximo pagamento</SectionTitle>
            <div className="border-t border-hairline pt-3">
              <div className="font-display text-[22px] font-semibold tabular">{formatMoney(finance.next.amount)}</div>
              <div className={cn('mt-0.5 text-[12.5px]', finance.next.state === 'vencida' ? 'text-danger-fg' : 'text-faint')}>
                {finance.next.state === 'vencida' ? 'Venceu em ' : 'Vence em '}
                {formatDate(finance.next.due_date)}
              </div>
            </div>
          </section>
        )}
      </aside>
    </div>
  );
}

type AnalysisRow = PortalProject['analysis']['rows'][number];

type CityRow = PortalProject['cityWait']['rows'][number];

function PhaseRow({ index, phase: ph, analysis, city }: { index: number; phase: PortalPhase; analysis: AnalysisRow | null; city: CityRow | null }) {
  const when =
    ph.state === 'done'
      ? ph.finishedAt
        ? `Concluída em ${dm(ph.finishedAt)}`
        : 'Concluída'
      : ph.start || ph.end
        ? `${dm(ph.start ?? ph.end)} a ${dm(ph.end ?? ph.start)}`
        : 'Datas a definir';
  return (
    <li className="flex items-start gap-3.5 border-t border-hairline py-3.5" data-portal-phase={ph.name} data-state={ph.state}>
      <span
        aria-hidden
        className={cn(
          'mt-px flex h-6 w-6 shrink-0 items-center justify-center rounded-[2px] text-[11.5px] font-semibold tabular',
          ph.state === 'done' && 'bg-ink text-surface',
          ph.state === 'current' && 'bg-brand-600 text-white',
          ph.state === 'next' && 'border border-stone-300 text-faint',
        )}
      >
        {ph.state === 'done' ? <Check className="h-3.5 w-3.5" strokeWidth={2.4} /> : index}
      </span>
      <div className="min-w-0 flex-1">
        <div className={cn('text-body', ph.state === 'current' ? 'font-semibold text-ink' : ph.state === 'done' ? 'text-stone-700' : 'text-muted')}>
          {ph.name}
          {ph.state === 'current' && <span className="ml-2 align-middle text-[11px] font-semibold uppercase tracking-[0.08em] text-brand-600">agora</span>}
        </div>
        {analysis && analysis.times > 0 && (
          <div className="mt-0.5 text-[12.5px] text-warning-fg" data-phase-analysis={analysis.days}>
            {analysis.open ? `Com você para análise há ${daysLabel(analysis.days)}` : `Ficou com você para análise por ${daysLabel(analysis.days)}`}
            {analysis.times > 1 && ` (${analysis.times} vezes)`}
          </div>
        )}
        {analysis && (analysis.pauseDays > 0 || analysis.pauseOpen) && (
          <div className="mt-0.5 text-[12.5px] text-warning-fg" data-phase-client-pause={analysis.pauseDays}>
            {analysis.pauseOpen ? `Pausado a seu pedido há ${daysLabel(analysis.pauseDays)}` : `Ficou pausado a seu pedido por ${daysLabel(analysis.pauseDays)}`}
          </div>
        )}
        {city && (
          <div className="mt-0.5 text-[12.5px] text-info-fg" data-phase-city={city.days}>
            {city.open ? `Aguardando a prefeitura há ${daysLabel(city.days)}` : `Aguardou a prefeitura por ${daysLabel(city.days)}`}
            {city.times > 1 && ` (${city.times} vezes)`}
          </div>
        )}
      </div>
      <div className="shrink-0 pt-0.5 text-right text-[12.5px] tabular text-faint">
        {when}
        {ph.state !== 'done' && ph.days ? <span className="block">{dayCount(ph.days)}</span> : null}
      </div>
    </li>
  );
}

const BAR: Record<PortalPhase['state'], string> = {
  done: 'bg-ink',
  current: 'bg-brand-600',
  next: 'bg-stone-300',
};

/** Cronograma: uma barra por etapa, do início ao fim, no período do projeto, com a linha de hoje. */
function ScheduleCard({ schedule: s, analysis, city }: { schedule: PortalSchedule; analysis: AnalysisRow[]; city: CityRow[] }) {
  const lines = (
    <>
      {s.months.map((m) => (
        <span key={m.key} className="absolute inset-y-0 w-px bg-line/70" style={{ left: `${m.left}%` }} />
      ))}
      {s.today != null && <span className="absolute inset-y-0 w-[2px] -translate-x-1/2 bg-brand-600" style={{ left: `${s.today}%` }} />}
    </>
  );
  return (
    <section className="panel !pb-4" aria-label="Cronograma" data-portal-schedule>
      <SectionTitle
        aside={
          <span className="hidden flex-wrap items-center gap-4 text-[12px] text-muted sm:flex">
            <Legend className={BAR.done}>Concluída</Legend>
            <Legend className={BAR.current}>Em andamento</Legend>
            <Legend className={BAR.next}>Próxima</Legend>
          </span>
        }
      >
        Cronograma
      </SectionTitle>
      <p className="-mt-2 mb-5 text-[13px] text-muted">
        De {longDate(s.start)} a {longDate(s.end)}
      </p>

      {/* Meses (e "Hoje") acima das barras */}
      <div className="grid sm:grid-cols-[230px_minmax(0,1fr)] sm:gap-x-5">
        <div className="hidden sm:block" />
        <div className="relative h-6 text-[11.5px] uppercase tracking-[0.06em] text-faint">
          {s.months.map((m) => (
            <span key={m.key} className="absolute top-0 whitespace-nowrap pl-1.5" style={{ left: `${m.left}%` }}>
              {m.label}
            </span>
          ))}
        </div>
      </div>

      <div className="relative">
        {/* Linhas dos meses e de hoje, contínuas na tela larga */}
        <div className="pointer-events-none absolute inset-y-0 left-[250px] right-0 hidden sm:block" aria-hidden>
          {lines}
        </div>
        <ol>
          {s.rows.map((r) => (
            <li
              key={r.name}
              className="grid items-center border-t border-hairline py-3 sm:grid-cols-[230px_minmax(0,1fr)] sm:gap-x-5"
              data-schedule-row={r.name}
              data-state={r.state}
              data-start={r.start ?? ''}
              data-end={r.end ?? ''}
            >
              <div className="min-w-0">
                <div className={cn('truncate text-[13.5px]', r.state === 'current' ? 'font-semibold text-ink' : r.state === 'done' ? 'text-stone-700' : 'text-muted')}>
                  {r.name}
                </div>
                <div className="text-[12px] tabular text-faint">
                  {r.start ? `${dm(r.start)} → ${dm(r.end)} · ${dayCount(r.days ?? 0)}` : 'Datas a definir'}
                  {(() => {
                    const a = analysis.find((x) => x.phase === r.name && x.times > 0);
                    const pz = analysis.find((x) => x.phase === r.name && (x.pauseDays > 0 || x.pauseOpen));
                    if (pz && !a) return <span className="text-warning-fg"> · pausado a seu pedido {dayCount(pz.pauseDays)}</span>;
                    return a ? <span className="text-warning-fg"> · com você {a.open ? `há ${dayCount(a.days)}` : dayCount(a.days)}</span> : null;
                  })()}
                  {(() => {
                    const c = city.find((x) => x.phase === r.name);
                    return c ? <span className="text-info-fg"> · prefeitura {c.open ? `há ${dayCount(c.days)}` : dayCount(c.days)}</span> : null;
                  })()}
                </div>
              </div>
              <div className="relative mt-2 h-6 sm:mt-0">
                <div className="pointer-events-none absolute inset-0 sm:hidden" aria-hidden>
                  {lines}
                </div>
                {r.left != null && r.width != null && (
                  <span
                    className={cn('absolute top-1/2 h-3 -translate-y-1/2 rounded-[1px]', BAR[r.state])}
                    style={{ left: `${r.left}%`, width: `${r.width}%` }}
                    title={`${r.name}: ${formatDate(r.start)} a ${formatDate(r.end)}`}
                  />
                )}
              </div>
            </li>
          ))}
        </ol>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-hairline pt-3 text-[12px] text-muted">
        <span className="flex flex-wrap gap-x-4 gap-y-2 sm:hidden">
          <Legend className={BAR.done}>Concluída</Legend>
          <Legend className={BAR.current}>Em andamento</Legend>
          <Legend className={BAR.next}>Próxima</Legend>
        </span>
        {s.today != null && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-[2px] bg-brand-600" /> Hoje, {dm(today())}
          </span>
        )}
      </div>
    </section>
  );
}

function Legend({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn('h-2 w-3.5 rounded-[1px]', className)} />
      {children}
    </span>
  );
}

function Documents({ documents }: { documents: PortalDocument[] }) {
  return (
    <section data-portal-documents>
      <SectionTitle aside={documents.length > 0 && <span className="text-[13px] tabular text-faint">{documents.length}</span>}>Documentos do projeto</SectionTitle>
      {documents.length === 0 ? (
        <div className="panel py-8 text-center text-body text-muted">Os documentos do projeto (contrato, plantas, memoriais) aparecem aqui.</div>
      ) : (
        <ul className="panel !py-1">
          {documents.map((d) => (
            <DocumentRow key={d.id} doc={d} />
          ))}
        </ul>
      )}
    </section>
  );
}

function DocumentRow({ doc: d, compact }: { doc: PortalDocument; compact?: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const kind = documentKind(d);
  const open = async () => {
    setBusy(true);
    try {
      await openTeamFile({ id: d.id, name: d.name, path: d.path, size: d.size ?? 0, type: d.type ?? '', uploaded_at: d.uploaded_at ?? '' });
    } catch {
      toast.error('Não foi possível abrir o documento agora. Tente de novo ou fale com o escritório.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className={cn('border-hairline', compact ? 'border-t' : 'border-b last:border-b-0')} data-portal-document={d.name}>
      <button type="button" onClick={open} disabled={busy} className={cn('group flex w-full items-center gap-3 text-left', compact ? 'py-2.5' : 'py-3.5')}>
        <span
          className={cn(
            'flex shrink-0 items-center justify-center rounded-[2px]',
            compact ? 'h-8 w-8' : 'h-10 w-10',
            kind === 'PDF' ? 'bg-[#232323] text-[#E6DACF]' : 'bg-stone-100 text-stone-600',
          )}
        >
          {kind === 'Imagem' ? <ImageIcon className="h-4 w-4" strokeWidth={1.6} /> : <FileText className="h-4 w-4" strokeWidth={1.6} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn('block truncate text-ink group-hover:underline group-hover:underline-offset-4', compact ? 'text-[13px]' : 'text-[14px] font-medium')}>{d.name}</span>
          <span className="block text-[12px] tabular text-faint">
            {[kind, d.size ? formatBytes(d.size) : null, d.uploaded_at ? formatDate(d.uploaded_at.slice(0, 10)) : null].filter(Boolean).join(' · ')}
          </span>
        </span>
        {!compact && (
          <span className="hidden h-9 shrink-0 items-center gap-1.5 rounded-[2px] border border-line-strong px-3 text-[13px] font-medium group-hover:bg-canvas sm:inline-flex">
            {busy ? <span className="spinner" aria-hidden /> : <Download className="h-3.5 w-3.5" strokeWidth={1.8} />}
            Abrir
          </span>
        )}
      </button>
    </li>
  );
}

function Minutes({ minutes }: { minutes: PortalMinute[] }) {
  if (!minutes.length) {
    return (
      <section data-portal-minutes>
        <SectionTitle>Atas de reunião</SectionTitle>
        <div className="panel py-8 text-center text-body text-muted">As atas das reuniões, com o que foi conversado e decidido, aparecem aqui.</div>
      </section>
    );
  }
  return (
    <div data-portal-minutes>
      <SectionTitle>Atas de reunião</SectionTitle>
      <ol className="space-y-4">
        {minutes.map((m) => {
          const d = parseDate(m.date);
          return (
            <li key={m.id} className="panel !p-0 overflow-hidden" data-portal-minute={m.title}>
              <div className="flex flex-col sm:flex-row">
                <div className="flex shrink-0 items-baseline gap-2 bg-[#232323] px-5 py-3 text-[#E6DACF] sm:w-28 sm:flex-col sm:items-center sm:justify-center sm:gap-0 sm:py-6">
                  <span className="font-display text-[26px] font-semibold leading-none tabular text-white sm:text-[34px]">{d.getDate()}</span>
                  <span className="text-[12px] uppercase tracking-[0.12em] sm:mt-1.5">
                    {MONTHS[d.getMonth()]} {d.getFullYear()}
                  </span>
                </div>
                <div className="min-w-0 flex-1 px-5 py-5 md:px-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-display text-[17px] font-semibold leading-snug">{m.title}</h3>
                      {m.participants && <p className="mt-1 text-[13px] text-muted">Participantes: {m.participants}</p>}
                    </div>
                    {m.file_url && (
                      <a
                        href={m.file_url}
                        target="_blank"
                        rel="noreferrer"
                        data-portal-minute-file
                        className="inline-flex h-9 shrink-0 items-center gap-2 rounded-[2px] border border-line-strong px-3 text-[13px] font-medium hover:bg-canvas"
                      >
                        <FileText className="h-4 w-4" strokeWidth={1.7} /> Abrir ata (PDF)
                      </a>
                    )}
                  </div>
                  <div className="mt-4 grid gap-5 md:grid-cols-3">
                    <MinuteBlock label="Assuntos tratados">{m.topics}</MinuteBlock>
                    <MinuteBlock label="Decisões">{m.decisions}</MinuteBlock>
                    <MinuteBlock label="Próximos passos">{m.next_steps}</MinuteBlock>
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function MinuteBlock({ label, children }: { label: string; children: string | null }) {
  if (!children) return null;
  return (
    <div className="min-w-0 border-t-2 border-ink pt-2.5">
      <div className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-ink">{label}</div>
      <p className="mt-1.5 whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-stone-700">{children}</p>
    </div>
  );
}

const STATE_CHIP = {
  pago: 'bg-success-bg text-success-fg',
  vencida: 'bg-danger-bg text-danger-fg',
  a_vencer: 'bg-stone-100 text-stone-600',
} as const;

function FinanceCard({ finance: f }: { finance: PortalFinance }) {
  const pct = f.total > 0 ? Math.round((f.paid / f.total) * 100) : 0;
  return (
    <section className="panel !pb-4" aria-label="Pagamentos" data-portal-finance>
      <SectionTitle>Pagamentos</SectionTitle>
      <div className="grid gap-2 sm:grid-cols-3 sm:gap-3">
        <Total label="Total" value={f.total} />
        <Total label="Pago" value={f.paid} hint={`${pct}% do total`} />
        <Total label="A pagar" value={f.open} hint={f.overdue > 0 ? `${formatMoney(f.overdue)} vencido` : f.next ? `próxima em ${dm(f.next.due_date)}` : undefined} danger={f.overdue > 0} />
      </div>
      <div className="mt-4 h-1.5 bg-stone-100" aria-hidden>
        <div className="h-full bg-ink" style={{ width: `${pct}%` }} />
      </div>
      <ul className="mt-5">
        {f.items.map((x) => (
          <li key={x.id} className="flex items-center gap-3 border-t border-hairline py-3 text-[13.5px]" data-portal-installment={x.state}>
            <div className="min-w-0 flex-1">
              <div className="line-clamp-2 break-words text-ink">{entryTitle(x)}</div>
              <div className="text-[12.5px] tabular text-faint">
                {x.state === 'pago' && x.paid_at ? `Pago em ${formatDate(x.paid_at.slice(0, 10))}` : `Vencimento ${formatDate(x.due_date)}`}
              </div>
            </div>
            <span className="shrink-0 font-medium tabular">{formatMoney(x.amount)}</span>
            <span className={cn('w-[68px] shrink-0 rounded-[2px] py-0.5 text-center text-[11.5px] font-medium', STATE_CHIP[x.state])}>
              {x.state === 'pago' ? 'Pago' : x.state === 'vencida' ? 'Vencida' : 'A vencer'}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Total({ label, value, hint, danger }: { label: string; value: number; hint?: string; danger?: boolean }) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-3 rounded-[2px] border border-line/70 bg-subtle px-3.5 py-3 sm:block">
      <div className="text-[12px] text-faint">{label}</div>
      <div className="min-w-0 text-right sm:text-left">
        <div className="mt-0.5 whitespace-nowrap font-display text-[16px] font-semibold tabular md:text-[19px]" data-portal-total={label}>
          {formatMoney(value)}
        </div>
        {hint && <div className={cn('mt-0.5 text-[11.5px]', danger ? 'text-danger-fg' : 'text-faint')}>{hint}</div>}
      </div>
    </div>
  );
}

/** Tempo que o projeto ficou com o cliente analisando ou aguardando a resposta dele, por etapa. */
function AnalysisCard({ project: p }: { project: PortalProject }) {
  const max = Math.max(1, ...p.analysis.rows.map((r) => r.days + r.pauseDays));
  return (
    <section className="panel !pb-4" aria-label="Tempo com você" data-portal-analysis={p.analysis.total}>
      <SectionTitle>Tempo com você</SectionTitle>
      <div className="border-t border-hairline pt-3">
        <div className="font-display text-[26px] font-semibold leading-none tabular text-warning-fg">{dayCount(p.analysis.total)}</div>
        <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
          Dias em que o projeto ficou aguardando a sua análise ou a sua resposta{p.analysis.pauseDays > 0 ? ', ou pausado a seu pedido' : ''}. Nesse tempo a
          etapa fica parada até o seu retorno.
        </p>
        {p.analysis.pauseDays > 0 && (
          <p className="mt-2 flex flex-wrap gap-x-4 text-[12.5px] tabular text-stone-700">
            <span>Análise: {dayCount(p.analysis.analysisDays)}</span>
            <span>Pausa a seu pedido: {dayCount(p.analysis.pauseDays)}</span>
          </p>
        )}
      </div>
      <ul className="mt-3 space-y-2.5">
        {p.analysis.rows.map((r) => (
          <li key={r.phase} data-analysis-phase={r.phase}>
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="min-w-0 truncate text-stone-700">{r.phase}</span>
              <span className="shrink-0 tabular font-medium text-ink">
                {dayCount(r.days + r.pauseDays)}
                {(r.open || r.pauseOpen) && <span className="ml-1 text-[11.5px] font-normal text-warning-fg">agora</span>}
              </span>
            </div>
            <div className="mt-1 flex h-1 bg-stone-100" title={r.pauseDays ? `Análise ${dayCount(r.days)} · pausa a seu pedido ${dayCount(r.pauseDays)}` : undefined}>
              <div className="h-full bg-warning-solid" style={{ width: `${(r.days / max) * 100}%`, minWidth: r.days ? 3 : 0 }} />
              <div className="h-full bg-warning-solid/45" style={{ width: `${(r.pauseDays / max) * 100}%`, minWidth: r.pauseDays ? 3 : 0 }} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Tempo que o projeto ficou aguardando a prefeitura (aprovação), por etapa. */
function CityCard({ project: p }: { project: PortalProject }) {
  const max = Math.max(1, ...p.cityWait.rows.map((r) => r.days));
  return (
    <section className="panel !pb-4" aria-label="Tempo na prefeitura" data-portal-city={p.cityWait.total}>
      <SectionTitle>Tempo na prefeitura</SectionTitle>
      <div className="border-t border-hairline pt-3">
        <div className="font-display text-[26px] font-semibold leading-none tabular text-info-fg">{dayCount(p.cityWait.total)}</div>
        <p className="mt-2 text-[12.5px] leading-relaxed text-muted">Dias em que o projeto ficou aguardando a análise ou a aprovação da prefeitura.</p>
      </div>
      <ul className="mt-3 space-y-2.5">
        {p.cityWait.rows.map((r) => (
          <li key={r.phase} data-city-phase={r.phase}>
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="min-w-0 truncate text-stone-700">{r.phase}</span>
              <span className="shrink-0 font-medium tabular text-ink">
                {dayCount(r.days)}
                {r.open && <span className="ml-1 text-[11.5px] font-normal text-info-fg">agora</span>}
              </span>
            </div>
            <div className="mt-1 h-1 bg-stone-100">
              <div className="h-full bg-info-solid" style={{ width: `${Math.max(3, (r.days / max) * 100)}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
