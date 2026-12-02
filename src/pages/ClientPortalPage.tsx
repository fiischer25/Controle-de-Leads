// Portal do cliente (/portal/:token): página pública, sem login, só leitura. Mostra os projetos do
// cliente dono do link (etapas, andamento, prazo), o botão da pasta de arquivos no OneDrive e, se o
// escritório deixar, as parcelas e pagamentos.

import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Check, ExternalLink, FolderOpen, Hourglass, Lock } from 'lucide-react';
import { backend } from '../lib/backend';
import { useBranding } from '../context/BrandingContext';
import { portalView, type PortalData, type PortalFinance, type PortalPhase, type PortalProject } from '../lib/clientPortal';
import { daysLabel, sinceLabel } from '../lib/clientWait';
import { cn, formatDate, formatDateShort, formatMoney, today } from '../lib/utils';
import { BrandMark } from '../components/layout/Logo';
import { ProgressBar, Spinner } from '../components/ui';

type State = { status: 'loading' } | { status: 'ok'; data: PortalData; at: Date } | { status: 'invalid' } | { status: 'error'; message: string };

export default function ClientPortalPage() {
  const { token = '' } = useParams();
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

  return (
    <div className="min-h-screen bg-canvas text-ink" data-client-portal>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-4 md:px-6">
          <div className="flex min-w-0 items-center">
            <BrandMark size="md" />
          </div>
          <span className="text-[11.5px] font-medium uppercase tracking-[0.14em] text-faint">Portal do cliente</span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pb-16 pt-8 md:px-6 md:pt-12">
        {state.status === 'loading' && (
          <div className="flex justify-center py-24">
            <Spinner />
          </div>
        )}
        {(state.status === 'invalid' || state.status === 'error') && (
          <div className="panel py-12 text-center" data-portal-invalid>
            <span className="mx-auto mb-4 flex h-10 w-10 items-center justify-center rounded-[2px] bg-stone-100 text-stone-600">
              <Lock className="h-5 w-5" strokeWidth={1.6} />
            </span>
            <h1 className="font-display text-[20px] font-semibold">Link indisponível</h1>
            <p className="mx-auto mt-2 max-w-sm text-body text-muted">
              {state.status === 'error' ? state.message : 'Este link foi desativado ou não existe mais. Peça um novo link ao escritório.'}
            </p>
          </div>
        )}
        {view && state.status === 'ok' && (
          <>
            <div className="mb-8 md:mb-10">
              <h1 className="font-display text-[26px] font-semibold leading-tight md:text-[30px]">Olá, {view.firstName}</h1>
              <p className="mt-2 text-body text-muted">
                Aqui você acompanha {view.projects.length === 1 ? 'seu projeto' : 'seus projetos'} com a {office_name}: etapas, andamento e arquivos.
              </p>
            </div>

            {view.projects.length === 0 ? (
              <div className="panel py-10 text-center text-body text-muted">Seu projeto está sendo preparado. Em breve ele aparece aqui.</div>
            ) : (
              <div className="space-y-6">
                {view.projects.map((p) => (
                  <ProjectCard key={p.id} project={p} />
                ))}
              </div>
            )}

            {view.finance && <FinanceCard finance={view.finance} />}

            <footer className="mt-12 border-t border-line pt-5 text-[12.5px] text-faint">
              <p>
                Atualizado em {formatDate(today())} às {state.at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}. Este link é pessoal: não compartilhe.
              </p>
              <p className="mt-1">{office_name}</p>
            </footer>
          </>
        )}
      </main>
    </div>
  );
}

function ProjectCard({ project: p }: { project: PortalProject }) {
  return (
    <section className="panel !pb-5 md:!pb-6" aria-label={p.name} data-portal-project={p.name}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <div className="text-[12.5px] text-faint">{[p.type, p.city].filter(Boolean).join(' · ') || p.code}</div>
          <h2 className="mt-0.5 font-display text-[19px] font-semibold leading-snug">{p.name}</h2>
        </div>
        <span
          data-portal-status={p.status}
          className={cn(
            'mt-0.5 shrink-0 rounded-[2px] px-2 py-0.5 text-[12px] font-medium',
            p.finished ? 'bg-success-bg text-success-fg' : p.status === 'obra' ? 'bg-sand-100 text-sand-700' : p.status === 'pausado' ? 'bg-stone-100 text-stone-600' : 'bg-info-bg text-info-fg',
          )}
        >
          {p.statusLabel}
        </span>
      </div>

      {p.filesUrl && (
        <a
          href={p.filesUrl}
          target="_blank"
          rel="noreferrer"
          data-portal-files
          className="mt-5 flex h-12 w-full items-center justify-center gap-2.5 rounded-[2px] bg-[#232323] px-4 text-[15px] font-medium text-white transition-colors hover:bg-[#111111] dark:bg-[#E6DACF] dark:text-[#232323] dark:hover:bg-[#F4EDE7] sm:w-auto sm:justify-start"
        >
          <FolderOpen className="h-[18px] w-[18px]" strokeWidth={1.7} />
          Abrir arquivos do projeto
          <ExternalLink className="h-3.5 w-3.5 opacity-70" strokeWidth={1.8} />
        </a>
      )}

      {p.waiting && (
        <div className="mt-5 flex gap-3 rounded-[2px] border border-warning-line bg-warning-bg px-3.5 py-3 text-warning-fg" data-portal-waiting={p.waiting.days}>
          <Hourglass className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.8} />
          <div className="text-[13.5px] leading-relaxed">
            <b className="font-semibold">Aguardando seu retorno</b> sobre {p.waiting.phase} ({sinceLabel(p.waiting.days)}).
            <span className="block text-[13px] opacity-90">Assim que você nos responder, seguimos com o projeto.</span>
          </div>
        </div>
      )}

      <div className="mt-6">
        <div className="flex items-baseline justify-between gap-3 text-[13px]">
          <span className="min-w-0 truncate text-muted">
            {p.finished ? 'Projeto finalizado' : <>Etapa atual: <b className="font-semibold text-ink" data-portal-stage>{p.stage}</b></>}
          </span>
          <span className="shrink-0 font-semibold tabular" data-portal-progress>
            {p.progress}%
          </span>
        </div>
        <ProgressBar value={p.progress} className="mt-2 h-1.5" />
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-4 text-[13px]">
        <div>
          <dt className="text-faint">Início</dt>
          <dd className="mt-0.5 tabular">{formatDate(p.start)}</dd>
        </div>
        <div>
          <dt className="text-faint">{p.finished ? 'Entregue' : 'Previsão de entrega'}</dt>
          <dd className="mt-0.5 tabular">{p.due ? formatDate(p.due) : 'A definir'}</dd>
        </div>
      </dl>

      {p.phases.length > 0 && (
        <div className="mt-6">
          <h3 className="mb-1 text-[11.5px] font-medium uppercase tracking-[0.08em] text-faint">Etapas</h3>
          <ol>
            {p.phases.map((ph) => (
              <PhaseRow key={ph.name} phase={ph} waitingDays={p.waiting && p.waiting.phase === ph.name ? p.waiting.days : null} />
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}

function PhaseRow({ phase: ph, waitingDays }: { phase: PortalPhase; waitingDays: number | null }) {
  const when =
    ph.state === 'done'
      ? ph.finishedAt
        ? `Concluída em ${formatDateShort(ph.finishedAt)}`
        : 'Concluída'
      : ph.end
        ? ph.state === 'current'
          ? `Previsão: até ${formatDateShort(ph.end)}`
          : ph.start
            ? `${formatDateShort(ph.start)} a ${formatDateShort(ph.end)}`
            : `Até ${formatDateShort(ph.end)}`
        : '';
  return (
    <li className="flex items-start gap-3 border-t border-hairline py-3" data-portal-phase={ph.name} data-state={ph.state}>
      <span
        aria-hidden
        className={cn(
          'mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[2px]',
          ph.state === 'done' && 'bg-ink text-surface',
          ph.state === 'current' && 'border-2 border-brand-600 bg-brand-100',
          ph.state === 'next' && 'border border-stone-300',
        )}
      >
        {ph.state === 'done' && <Check className="h-3 w-3" strokeWidth={2.6} />}
      </span>
      <div className="min-w-0 flex-1">
        <div className={cn('text-body', ph.state === 'current' ? 'font-semibold text-ink' : ph.state === 'done' ? 'text-stone-700' : 'text-muted')}>
          {ph.name}
          {ph.state === 'current' && <span className="ml-2 text-[12px] font-medium text-brand-600">agora</span>}
        </div>
        {waitingDays != null && (
          <div className="mt-0.5 text-[12.5px] text-warning-fg">Com você para análise há {daysLabel(waitingDays)}</div>
        )}
      </div>
      {when && <div className="shrink-0 pt-px text-right text-[12.5px] tabular text-faint">{when}</div>}
    </li>
  );
}

const STATE_CHIP = {
  pago: 'bg-success-bg text-success-fg',
  vencida: 'bg-danger-bg text-danger-fg',
  a_vencer: 'bg-stone-100 text-stone-600',
} as const;

function FinanceCard({ finance: f }: { finance: PortalFinance }) {
  return (
    <section className="panel mt-6 !pb-4" aria-label="Pagamentos" data-portal-finance>
      <h2 className="font-display text-[19px] font-semibold">Pagamentos</h2>
      <div className="mt-4 grid gap-2 sm:grid-cols-3 sm:gap-3">
        <Total label="Total" value={f.total} />
        <Total label="Pago" value={f.paid} />
        <Total label="A pagar" value={f.open} hint={f.overdue > 0 ? `${formatMoney(f.overdue)} vencido` : f.next ? `próxima ${formatDateShort(f.next.due_date)}` : undefined} danger={f.overdue > 0} />
      </div>
      <ul className="mt-5">
        {f.items.map((x) => (
          <li key={x.id} className="flex items-center gap-3 border-t border-hairline py-3 text-[13.5px]" data-portal-installment={x.state}>
            <div className="min-w-0 flex-1">
              <div className="line-clamp-2 break-words text-ink">{x.description}</div>
              <div className="text-[12.5px] text-faint tabular">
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
    <div className="flex min-w-0 items-baseline justify-between gap-3 rounded-[2px] border border-line/70 bg-subtle px-3 py-2.5 sm:block">
      <div className="text-[12px] text-faint">{label}</div>
      <div className="min-w-0 text-right sm:text-left">
        <div className="mt-0.5 whitespace-nowrap text-[15px] font-semibold tabular md:text-[16px]" data-portal-total={label}>
          {formatMoney(value)}
        </div>
        {hint && <div className={cn('mt-0.5 text-[11.5px]', danger ? 'text-danger-fg' : 'text-faint')}>{hint}</div>}
      </div>
    </div>
  );
}
