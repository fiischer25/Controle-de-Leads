import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDownLeft, ArrowUpRight, ChevronDown, ChevronRight, Scale, Wallet } from 'lucide-react';
import type { FinanceEntry } from '../../lib/types';
import { officeCashTotals } from '../../lib/finance';
import { cn, formatCurrency, formatMoney, MONTHS_FULL } from '../../lib/utils';
import type { FinanceOverview } from './useFinanceOverview';
import { ActionLink, FitText } from '../ui';
import { EntryList } from './EntryList';

/** Cartão de indicador: rótulo, valor em destaque, detalhe e barra de progresso opcional. */
export function KpiCard({
  label,
  value,
  sub,
  tone = 'neutral',
  progress,
  icon,
}: {
  label: string;
  value: string;
  sub?: ReactNode;
  tone?: 'neutral' | 'success' | 'danger';
  /** Ex.: recebido / previsto no mês. */
  progress?: { value: number; max: number; tone: 'success' | 'danger' | 'neutral' };
  icon?: ReactNode;
}) {
  const pct = progress && progress.max > 0 ? Math.min(100, Math.round((progress.value / progress.max) * 100)) : 0;
  return (
    <div className="metric-tile md:px-5">
      <div className="flex items-center justify-between gap-2 text-[12.5px] font-medium text-muted">
        {label}
        {icon && <span className="text-faint">{icon}</span>}
      </div>
      <FitText
        className={cn(
          'mt-1.5 font-display text-[22px] font-semibold leading-7 tabular tracking-[-0.015em] md:mt-2 md:text-[28px] md:leading-8',
          tone === 'success' ? 'text-success-fg' : tone === 'danger' ? 'text-danger-fg' : 'text-ink',
        )}
      >
        {value}
      </FitText>
      {progress && (
        <div className="mt-3 h-1.5 overflow-hidden rounded-sm bg-stone-100" aria-hidden>
          <div
            className={cn('h-full rounded-sm', progress.tone === 'success' ? 'bg-success-solid' : progress.tone === 'danger' ? 'bg-danger-solid' : 'bg-stone-500')}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
      {sub && <div className="mt-2 text-[12.5px] text-muted">{sub}</div>}
    </div>
  );
}

export interface CashMonth {
  key: string;
  label: string;
  in: number;
  out: number;
  /** Mês futuro (previsto pelos vencimentos em aberto). */
  forecast: boolean;
  current: boolean;
}

/**
 * Fluxo de caixa: entradas e saídas por mês, realizadas nos meses passados e previstas nos
 * próximos (pelos vencimentos em aberto), com o resultado de cada mês.
 */
export function CashFlowChart({ months, onSelect }: { months: CashMonth[]; onSelect?: (key: string) => void }) {
  const inLabel = 'Entradas do mês';
  const outLabel = 'Contas do mês';
  const max = Math.max(1, ...months.flatMap((m) => [m.in, m.out]));
  return (
    <div>
      <div className="flex items-center gap-5 pb-4 text-[12.5px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-success-solid" aria-hidden /> {inLabel}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-danger-solid" aria-hidden /> {outLabel}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-stone-400" aria-hidden /> Previsto
        </span>
      </div>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}>
        {months.map((m) => {
          const result = Math.round((m.in - m.out) * 100) / 100;
          return (
            <div
              key={m.key}
              data-flow-month={m.key}
              role={onSelect ? 'button' : undefined}
              tabIndex={onSelect ? 0 : undefined}
              aria-label={onSelect ? `Ver ${m.label} (${m.key.slice(0, 4)})` : undefined}
              aria-pressed={onSelect ? m.current : undefined}
              onClick={onSelect ? () => onSelect(m.key) : undefined}
              onKeyDown={onSelect ? (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect(m.key)) : undefined}
              className={cn(
                'flex flex-col items-center rounded-lg px-1 pb-2 pt-3',
                m.current && 'bg-subtle ring-1 ring-line',
                onSelect && !m.current && 'cursor-pointer hover:bg-canvas',
              )}
            >
              <div className="flex h-40 w-full items-end justify-center gap-1">
                {(['in', 'out'] as const).map((k) => (
                  <div
                    key={k}
                    title={`${k === 'in' ? inLabel : outLabel}${m.forecast ? ' (previsto)' : ''} · ${m.label}: ${formatMoney(m[k])}`}
                    className={cn(
                      'w-1/3 max-w-[18px] rounded-t-[2px]',
                      k === 'in' ? 'bg-success-solid' : 'bg-danger-solid',
                      m.forecast && 'opacity-40 outline-dashed outline-1 outline-offset-0',
                    )}
                    style={{ height: `${Math.max(m[k] > 0 ? 3 : 0, (m[k] / max) * 100)}%` }}
                  />
                ))}
              </div>
              <div className={cn('mt-2 text-[12px]', m.current ? 'font-semibold text-ink' : 'text-faint')}>
                {m.label}
                {m.key.slice(5) === '01' && <span className="ml-0.5 text-[10.5px] font-normal text-faint">'{m.key.slice(2, 4)}</span>}
              </div>
              <div className={cn('text-[11.5px] tabular', result < 0 ? 'text-danger-fg' : result > 0 ? 'text-success-fg' : 'text-faint')} title={formatMoney(result)}>
                {result === 0 ? '—' : `${result > 0 ? '+' : '−'}${formatCurrency(Math.abs(result)).replace('R$', '').trim()}`}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface OfficeCashMonth {
  key: string;
  label: string;
  /** Entradas − contas do mês (o que sobra para o caixa do escritório). */
  value: number;
  /** Mês futuro (previsto pelos vencimentos em aberto). */
  forecast: boolean;
  /** Mês atual: realizado + o que ainda vence nele. */
  partial: boolean;
  current: boolean;
}

const signedShort = (v: number) => (v === 0 ? '—' : `${v > 0 ? '+' : '−'}${formatCurrency(Math.abs(v)).replace('R$', '').trim()}`);

/**
 * Caixa do escritório: quanto sobrou em cada mês (entradas − contas do mês), que vai para o caixa,
 * com barras acima da linha do zero quando sobrou e abaixo quando faltou, e o acumulado.
 */
export function OfficeCashChart({ months, selected, onSelect }: { months: OfficeCashMonth[]; selected: string; onSelect?: (key: string) => void }) {
  const totals = officeCashTotals(months, selected);
  // No celular, abre mostrando o mês escolhido (o último, à direita)
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, [selected]);
  const sel = months.find((m) => m.key === selected);
  const year = selected.slice(0, 4);
  const up = Math.max(0, ...months.map((m) => m.value));
  const down = Math.max(0, ...months.map((m) => -m.value));
  const span = up + down || 1;
  const H = 160;
  const upH = down === 0 ? H : up === 0 ? 0 : Math.round((H * up) / span);
  const downH = H - upH;
  const tone = (v: number) => (v < 0 ? 'danger' : v > 0 ? 'success' : 'neutral') as 'danger' | 'success' | 'neutral';
  return (
    <div data-office-cash>
      <div className="grid grid-cols-1 gap-px overflow-hidden rounded-[2px] border border-line bg-line sm:grid-cols-3">
        {[
          { label: `Sobrou em ${sel ? MONTHS_FULL[Number(selected.slice(5)) - 1] : 'no mês'}`, value: totals.month, sub: sel?.forecast ? 'previsto' : sel?.partial ? 'mês em andamento: inclui o que ainda vence' : 'entradas − contas do mês' },
          { label: `Acumulado em ${year}`, value: totals.year, sub: `de janeiro até ${sel?.label.toLowerCase() ?? 'o mês'}` },
          { label: 'Acumulado em 12 meses', value: totals.total, sub: `${months[0]?.label.toLowerCase()}/${months[0]?.key.slice(2, 4)} a ${sel?.label.toLowerCase()}/${selected.slice(2, 4)}` },
        ].map((t) => (
          <div key={t.label} className="bg-surface px-4 py-3" data-office-tile={t.label}>
            <div className="text-[12.5px] font-medium text-muted">{t.label}</div>
            <div className={cn('mt-1 font-display text-[22px] font-semibold leading-7 tabular', tone(t.value) === 'danger' ? 'text-danger-fg' : 'text-ink')}>
              {t.value < 0 ? '−' : ''}
              {formatMoney(Math.abs(t.value))}
            </div>
            <div className="mt-0.5 text-[12px] text-faint">{t.sub}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-5 pb-3 pt-5 text-[12.5px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-success-solid" aria-hidden /> Sobrou (vai para o caixa)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-danger-solid" aria-hidden /> Faltou (saiu do caixa)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-stone-400" aria-hidden /> Previsto
        </span>
      </div>
      {/* No celular o gráfico rola de lado (os 12 valores não cabem em 390px) */}
      <div ref={scroller} className="-mx-1 overflow-x-auto px-1">
        <div className="grid min-w-[640px] gap-1.5" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}>
          {months.map((m) => {
            const h = m.value === 0 ? 0 : Math.max(3, (Math.abs(m.value) / span) * H);
            const bar = (
              <div
                title={`${m.label}/${m.key.slice(2, 4)}: ${m.value >= 0 ? 'sobrou' : 'faltou'} ${formatMoney(Math.abs(m.value))}${m.forecast ? ' (previsto)' : m.partial ? ' (mês em andamento)' : ''}`}
                className={cn('w-1/2 max-w-[22px]', m.value >= 0 ? 'rounded-t-[2px] bg-success-solid' : 'rounded-b-[2px] bg-danger-solid', m.forecast && 'opacity-40 outline-dashed outline-1 outline-offset-0')}
                style={{ height: `${h}px` }}
              />
            );
            return (
              <div
                key={m.key}
                data-office-month={m.key}
                role={onSelect ? 'button' : undefined}
                tabIndex={onSelect ? 0 : undefined}
                aria-label={onSelect ? `Ver ${m.label} (${m.key.slice(0, 4)}): ${m.value >= 0 ? 'sobrou' : 'faltou'} ${formatMoney(Math.abs(m.value))}` : undefined}
                aria-pressed={onSelect ? m.current : undefined}
                onClick={onSelect ? () => onSelect(m.key) : undefined}
                onKeyDown={onSelect ? (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect(m.key)) : undefined}
                className={cn('flex flex-col items-center rounded-lg px-1 pb-2 pt-3', m.current && 'bg-subtle ring-1 ring-line', onSelect && !m.current && 'cursor-pointer hover:bg-canvas')}
              >
                <div className="flex w-full items-end justify-center" style={{ height: upH }}>
                  {m.value > 0 && bar}
                </div>
                <div className="h-px w-full bg-stone-300" aria-hidden />
                <div className="flex w-full items-start justify-center" style={{ height: downH }}>
                  {m.value < 0 && bar}
                </div>
                <div className={cn('mt-2 text-[12px]', m.current ? 'font-semibold text-ink' : 'text-faint')}>
                  {m.label}
                  {m.key.slice(5) === '01' && <span className="ml-0.5 text-[10.5px] font-normal text-faint">'{m.key.slice(2, 4)}</span>}
                </div>
                <div className={cn('text-[11.5px] tabular', m.value < 0 ? 'text-danger-fg' : m.value > 0 ? 'text-muted' : 'text-faint')} title={formatMoney(m.value)}>
                  {signedShort(m.value)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** A receber por mês: tabela com parcelas e valor de cada mês; clique para ver as parcelas. */
export function ReceivablesByMonth({
  months,
  onOpen,
  monthLabel,
}: {
  months: Array<{ key: string; items: FinanceEntry[]; total: number }>;
  onOpen: (e: FinanceEntry) => void;
  monthLabel: (key: string) => string;
}) {
  const [open, setOpen] = useState<string | null>(months[0]?.key ?? null);
  const max = Math.max(1, ...months.map((m) => m.total));
  if (months.length === 0) return <p className="border-t border-hairline py-4 text-[13px] text-faint">Nenhuma receita em aberto nos próximos 12 meses.</p>;
  return (
    <div className="overflow-hidden rounded-[2px] border border-line bg-surface shadow-card">
      <div className="grid grid-cols-[minmax(0,1fr)_90px_140px_minmax(0,1.2fr)_90px] gap-4 border-b border-line bg-subtle px-4 py-2.5 text-[12px] font-medium text-faint">
        <span>Mês</span>
        <span className="text-right">Parcelas</span>
        <span className="text-right">A receber</span>
        <span />
        <span />
      </div>
      {months.map((m) => {
        const isOpen = open === m.key;
        return (
          <div key={m.key} className="border-b border-line/70 last:border-b-0">
            <button
              type="button"
              onClick={() => setOpen(isOpen ? null : m.key)}
              aria-expanded={isOpen}
              className="grid w-full grid-cols-[minmax(0,1fr)_90px_140px_minmax(0,1.2fr)_90px] items-center gap-4 px-4 py-3 text-left hover:bg-subtle"
            >
              <span className="flex items-center gap-2 text-[14px] font-medium text-ink">
                {isOpen ? <ChevronDown className="h-4 w-4 text-faint" /> : <ChevronRight className="h-4 w-4 text-faint" />}
                {monthLabel(m.key)}
              </span>
              <span className="text-right text-[13.5px] tabular text-muted">{m.items.length}</span>
              <span className="text-right text-[14px] font-semibold tabular text-success-fg">{formatMoney(m.total)}</span>
              <span className="h-2 overflow-hidden rounded-sm bg-stone-100" aria-hidden>
                <span className="block h-full rounded-sm bg-success-solid/70" style={{ width: `${(m.total / max) * 100}%` }} />
              </span>
              <span className="text-right" onClick={(e) => e.stopPropagation()}>
                <ActionLink to={`/financeiro?aba=lancamentos&mes=${m.key}`} muted>
                  Ver mês
                </ActionLink>
              </span>
            </button>
            {isOpen && (
              <div className="border-t border-line/70 bg-subtle/50 px-4 pb-2">
                <EntryList entries={m.items} onOpen={onOpen} compact />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

const monthName = (key: string) => MONTHS_FULL[Number(key.split('-')[1]) - 1].toLowerCase();
const signed = (v: number) => `${v < 0 ? '−' : ''}${formatCurrency(Math.abs(v))}`;

/**
 * Cartões do mês: as entradas do mês pagam as contas do mesmo mês. Saldo, entradas (recebido
 * do previsto), contas (pago do previsto) e a sobra (entradas − contas do mês).
 */
export function MonthCards({ data }: { data: FinanceOverview }) {
  const cur = monthName(data.month);
  const t = data.totals;
  return (
    <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4" data-month-cards>
      {data.period === 'atual' ? (
        <KpiCard
          label="Saldo em contas"
          value={formatCurrency(data.balance)}
          tone={data.balance < 0 ? 'danger' : 'neutral'}
          icon={<Wallet className="h-4 w-4" strokeWidth={1.6} />}
          sub={
            <>
              Previsto no fim do mês: <b className="font-medium text-ink">{formatCurrency(data.projected)}</b>
            </>
          }
        />
      ) : (
        <KpiCard
          label={data.period === 'passado' ? `Saldo no fim de ${cur}` : `Saldo previsto no fim de ${cur}`}
          value={formatCurrency(data.balanceEnd)}
          tone={data.balanceEnd < 0 ? 'danger' : 'neutral'}
          icon={<Wallet className="h-4 w-4" strokeWidth={1.6} />}
          sub={
            data.period === 'passado' ? (
              <>
                No início do mês: <b className="font-medium text-ink">{formatCurrency(data.balanceStart)}</b>
              </>
            ) : (
              <>
                Hoje: <b className="font-medium text-ink">{formatCurrency(data.balance)}</b>
              </>
            )
          }
        />
      )}
      <KpiCard
        label={`Entradas de ${cur}`}
        value={formatCurrency(t.inPlanned)}
        tone="success"
        icon={<ArrowDownLeft className="h-4 w-4" strokeWidth={1.6} />}
        progress={{ value: t.inPaid, max: t.inPlanned, tone: 'success' }}
        sub={`recebido ${formatCurrency(t.inPaid)} · falta ${formatCurrency(Math.max(0, t.inOpen))}`}
      />
      <KpiCard
        label={`Contas de ${cur}`}
        value={formatCurrency(t.outPlanned)}
        tone="danger"
        icon={<ArrowUpRight className="h-4 w-4" strokeWidth={1.6} />}
        progress={{ value: t.outPaid, max: t.outPlanned, tone: 'danger' }}
        sub={`pago ${formatCurrency(t.outPaid)} · falta ${formatCurrency(Math.max(0, t.outOpen))}`}
      />
      {data.period === 'passado' ? (
        // Mês que já passou: a sobra é o que de fato aconteceu (recebido − pago)
        <KpiCard
          label={`Sobra de ${cur}`}
          value={signed(data.result)}
          tone={data.result < 0 ? 'danger' : data.result > 0 ? 'success' : 'neutral'}
          icon={<Scale className="h-4 w-4" strokeWidth={1.6} />}
          sub={`recebido − pago em ${cur} · previsto ${signed(data.leftover)}`}
        />
      ) : (
        <KpiCard
          label={`Sobra de ${cur}`}
          value={signed(data.leftover)}
          tone={data.leftover < 0 ? 'danger' : data.leftover > 0 ? 'success' : 'neutral'}
          icon={<Scale className="h-4 w-4" strokeWidth={1.6} />}
          sub={`entradas − contas de ${cur}${data.period === 'atual' ? ` · até agora ${signed(data.result)}` : ''}`}
        />
      )}
    </div>
  );
}
