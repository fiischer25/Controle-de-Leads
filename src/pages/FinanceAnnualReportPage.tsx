import { useEffect, useMemo, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ChevronLeft, ChevronRight, FileText, Printer } from 'lucide-react';
import { useData } from '../context/DataContext';
import { accountBalances, sum } from '../lib/finance';
import { annualReport, compactMoney, niceScale, type AnnualMonth } from '../lib/financeAnnual';
import { cn, formatDate, formatMoney, MONTHS_FULL, today } from '../lib/utils';
import { Button, FitText, IconButton } from '../components/ui';
import { useFinance } from '../components/finance/useFinance';

const MONTH_SHORT = MONTHS_FULL.map((m) => m.slice(0, 3));
const pct = (part: number, total: number) => (total > 0 ? `${Math.round((part / total) * 100)}%` : '—');
const signedMoney = (v: number) => `${v < 0 ? '−' : v > 0 ? '+' : ''}${formatMoney(Math.abs(v))}`;

/**
 * Relatório anual do escritório em A4 (imprimir ou salvar PDF): entradas e saídas de cada mês,
 * o que sobrou e foi para o caixa, o caixa acumulado no ano, receitas e despesas por categoria e
 * a tabela mês a mês. Regime de caixa (data do recebimento/pagamento), como o relatório do mês.
 */
export default function FinanceAnnualReportPage() {
  const { me, settings } = useData();
  const fin = useFinance();
  const [params, setParams] = useSearchParams();
  const t = today();
  const thisYear = Number(t.slice(0, 4));
  const year = /^\d{4}$/.test(params.get('ano') ?? '') ? Number(params.get('ano')) : thisYear;
  const setYear = (y: number) => setParams({ ano: String(y) }, { replace: true });

  // O relatório é sempre claro (impressão), mesmo com o tema escuro ligado
  useEffect(() => {
    const html = document.documentElement;
    const wasDark = html.classList.contains('dark');
    html.classList.remove('dark');
    const previousTitle = document.title;
    document.title = `Relatório anual ${year} · ${settings.office_name}`;
    return () => {
      if (wasDark) html.classList.add('dark');
      document.title = previousTitle;
    };
  }, [year, settings.office_name]);

  const r = useMemo(() => {
    const report = annualReport(fin.entries, year, t);
    const startDay = `${year - 1}-12-31`;
    const endDay = `${year}-12-31` < t ? `${year}-12-31` : t;
    const before = accountBalances(fin.accounts, fin.entries, startDay);
    const after = accountBalances(fin.accounts, fin.entries, endDay);
    const accounts = fin.accounts.filter((a) => a.active || before[a.id] || after[a.id]);
    return {
      ...report,
      startDay,
      endDay,
      startTotal: sum(accounts.map((a) => before[a.id] ?? 0)),
      endTotal: sum(accounts.map((a) => after[a.id] ?? 0)),
    };
  }, [fin.entries, fin.accounts, year, t]);

  const catName = (id: string) => fin.categoryMap[id]?.name ?? 'Sem categoria';
  const now = new Date();
  const generated = `${formatDate(t)} às ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const isCurrent = year === thisYear;
  const hasOpen = r.totals.openIn > 0 || r.totals.openOut > 0;
  const monthName = (m: AnnualMonth) => MONTHS_FULL[Number(m.key.slice(5)) - 1].toLowerCase();

  return (
    <div className="min-h-screen bg-canvas print:bg-white">
      <style>{'@page { size: A4; margin: 14mm 12mm; } @media print { body { background: #fff; } }'}</style>

      {/* Barra de ações (não sai na impressão) */}
      <div className="sticky top-0 z-10 border-b border-line bg-canvas/95 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-[860px] flex-wrap items-center gap-3 px-5 py-3">
          <Link to="/financeiro" className="inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-ink">
            <ArrowLeft className="h-4 w-4" /> Financeiro
          </Link>
          <div className="flex items-center gap-1">
            <IconButton label="Ano anterior" onClick={() => setYear(year - 1)}>
              <ChevronLeft className="h-4 w-4" />
            </IconButton>
            <span className="min-w-[64px] text-center text-[14px] font-medium tabular text-ink" data-report-year>
              {year}
            </span>
            <IconButton label="Próximo ano" onClick={() => setYear(year + 1)}>
              <ChevronRight className="h-4 w-4" />
            </IconButton>
          </div>
          <div className="flex-1" />
          <Link to="/financeiro/relatorio" className="inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-ink">
            <FileText className="h-4 w-4" /> Relatório do mês
          </Link>
          <Button variant="primary" icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
            Imprimir / salvar PDF
          </Button>
        </div>
        <p className="mx-auto max-w-[860px] px-5 pb-2 text-[12px] text-faint">
          Na janela de impressão, escolha <b>Salvar como PDF</b> no destino.
        </p>
      </div>

      <article
        className="mx-auto my-4 max-w-[860px] bg-white px-4 py-6 text-[12px] leading-[1.45] text-stone-900 shadow-surface [print-color-adjust:exact] [-webkit-print-color-adjust:exact] sm:my-8 sm:px-10 sm:py-10 print:my-0 print:max-w-none print:p-0 print:shadow-none"
        data-annual-report
      >
        <header className="flex items-start justify-between gap-6 border-b border-stone-300 pb-5">
          <div>
            {settings.logo_url ? (
              <img src={settings.logo_url} alt={settings.office_name} className="mb-2 h-10 w-auto object-contain" />
            ) : (
              <div className="mb-1 text-[14px] font-semibold tracking-[0.12em]">{settings.office_name.toUpperCase()}</div>
            )}
            <h1 className="font-display text-[24px] font-semibold leading-tight">Relatório anual</h1>
            <div className="text-[14px] text-stone-600">
              Entradas e saídas de {year}
              {isCurrent && ` · até ${formatDate(t)}`}
            </div>
          </div>
          <div className="text-right text-[11px] text-stone-500">
            Gerado em {generated}
            <br />
            por {me.name}
          </div>
        </header>

        {/* Resumo */}
        <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5 print:grid-cols-5" data-annual-summary>
          <Box label={`Saldo em ${formatDate(r.startDay)}`} value={formatMoney(r.startTotal)} />
          <Box label={`Entradas de ${year}`} value={formatMoney(r.totals.in)} tone="text-emerald-800" sub="recebido no ano" />
          <Box label={`Saídas de ${year}`} value={formatMoney(r.totals.out)} sub="pago no ano (com pró-labore)" />
          <Box
            label="Sobrou para o caixa"
            value={signedMoney(r.totals.result)}
            tone={r.totals.result < 0 ? 'text-red-800' : undefined}
            sub="entradas − saídas"
          />
          <Box label={`Saldo em ${formatDate(r.endDay)}`} value={formatMoney(r.endTotal)} />
        </section>
        <p className="mt-2 text-[11px] text-stone-500">
          Regime de caixa: cada valor entra no mês em que foi recebido ou pago. Transferências entre contas não entram.
          {r.best && (
            <>
              {' '}
              Melhor mês: <b className="text-stone-700">{monthName(r.best)}</b> ({signedMoney(r.best.result)})
            </>
          )}
          {r.worst && r.worst.key !== r.best?.key && (
            <>
              {' '}
              · pior mês: <b className="text-stone-700">{monthName(r.worst)}</b> ({signedMoney(r.worst.result)})
            </>
          )}
          {r.best && '.'}
        </p>
        {hasOpen && (
          <p className="mt-1 text-[11px] text-stone-500" data-annual-open>
            Ainda em aberto {isCurrent ? 'até dezembro' : `em ${year}`}: {formatMoney(r.totals.openIn)} a receber e {formatMoney(r.totals.openOut)} a pagar
            (tracejado nos gráficos, fora dos totais).
          </p>
        )}

        <Section title="Entradas e saídas mês a mês">
          <Legend
            items={[
              { swatch: 'bg-success-solid', label: 'Entradas (recebido)' },
              { swatch: 'bg-danger-solid', label: 'Saídas (pago)' },
              ...(hasOpen ? [{ swatch: 'border border-dashed border-stone-500 bg-stone-200', label: 'Previsto (em aberto)' }] : []),
            ]}
          />
          <FlowChart months={r.months} />
        </Section>

        <Section title="Caixa do escritório: o que sobrou em cada mês e o acumulado no ano">
          <Legend
            items={[
              { swatch: 'bg-success-solid', label: 'Sobrou (foi para o caixa)' },
              { swatch: 'bg-danger-solid', label: 'Faltou (saiu do caixa)' },
              { swatch: 'h-0.5 w-4 rounded-none bg-stone-800', label: 'Caixa acumulado no ano' },
            ]}
          />
          <ResultChart months={r.months} />
        </Section>

        <div className="grid gap-8 sm:grid-cols-2 print:grid-cols-2">
          <Section title="Receitas por categoria">
            <CategoryBars rows={r.income} total={r.totals.in} name={catName} tone="bg-success-solid" empty="Nenhum recebimento no ano." />
          </Section>
          <Section title="Despesas por categoria">
            <CategoryBars rows={r.expense} total={r.totals.out} name={catName} tone="bg-danger-solid" empty="Nenhum pagamento no ano." />
          </Section>
        </div>

        <Section title="Mês a mês">
          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full border-collapse" data-annual-table>
              <thead>
                <tr className="border-b border-stone-300 text-[10.5px] uppercase tracking-[0.05em] text-stone-500">
                  <th className="py-1.5 pr-3 text-left font-medium">Mês</th>
                  <th className="py-1.5 pr-3 text-right font-medium">Entradas</th>
                  <th className="py-1.5 pr-3 text-right font-medium">Saídas</th>
                  <th className="py-1.5 pr-3 text-right font-medium">Sobrou</th>
                  <th className="py-1.5 text-right font-medium">Caixa acumulado</th>
                </tr>
              </thead>
              <tbody>
                {r.months.map((m) => (
                  <tr key={m.key} className={cn('break-inside-avoid border-b border-stone-200', m.future && 'text-stone-400')} data-annual-row={m.key}>
                    <td className="py-1.5 pr-3">
                      {MONTHS_FULL[Number(m.key.slice(5)) - 1]}
                      {m.future && (m.openIn > 0 || m.openOut > 0) && <span className="ml-1 text-[10.5px]">(previsto: +{formatMoney(m.openIn)} / −{formatMoney(m.openOut)})</span>}
                    </td>
                    <td className="whitespace-nowrap py-1.5 pr-3 text-right tabular">{formatMoney(m.in)}</td>
                    <td className="whitespace-nowrap py-1.5 pr-3 text-right tabular">{formatMoney(m.out)}</td>
                    <td className={cn('whitespace-nowrap py-1.5 pr-3 text-right tabular', m.result < 0 && 'text-red-800')}>{signedMoney(m.result)}</td>
                    <td className={cn('whitespace-nowrap py-1.5 text-right tabular', m.cumulative < 0 && 'text-red-800')}>{m.future ? '—' : signedMoney(m.cumulative)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-semibold">
                  <td className="pt-2 pr-3">Total {year}</td>
                  <td className="whitespace-nowrap pt-2 pr-3 text-right tabular">{formatMoney(r.totals.in)}</td>
                  <td className="whitespace-nowrap pt-2 pr-3 text-right tabular">{formatMoney(r.totals.out)}</td>
                  <td className={cn('whitespace-nowrap pt-2 pr-3 text-right tabular', r.totals.result < 0 && 'text-red-800')}>{signedMoney(r.totals.result)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </Section>

        <footer className="mt-10 border-t border-stone-300 pt-3 text-[10.5px] text-stone-500">
          {settings.office_name} · Relatório gerado pelo sistema de gestão. Valores pelo regime de caixa (data do pagamento ou recebimento).
        </footer>
      </article>
    </div>
  );
}

function Box({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="min-w-0 rounded-[2px] border border-stone-200 px-3 py-2.5 print:px-2">
      <div className="text-[10.5px] uppercase tracking-[0.06em] text-stone-500">{label}</div>
      <FitText min={10} className={cn('mt-1 text-[15px] font-semibold tabular print:text-[12.5px]', tone)}>
        {value}
      </FitText>
      {sub && <div className="mt-0.5 text-[10.5px] text-stone-500">{sub}</div>}
    </div>
  );
}

function Section({ title, children, breakBefore }: { title: string; children: ReactNode; breakBefore?: boolean }) {
  return (
    <section className={cn('mt-8 break-inside-avoid', breakBefore && 'print:break-before-page')}>
      <h2 className="mb-2 text-[13px] font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Legend({ items }: { items: Array<{ swatch: string; label: string }> }) {
  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-stone-600">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          <span className={cn('inline-block h-2.5 w-2.5 rounded-[1px]', i.swatch)} aria-hidden />
          {i.label}
        </span>
      ))}
    </div>
  );
}

// Medidas dos gráficos (SVG em viewBox; escala com a largura da página)
const W = 760;
const H = 230;
const M = { left: 52, right: 12, top: 10, bottom: 26 };
const PW = W - M.left - M.right;
const PH = H - M.top - M.bottom;
const col = (i: number) => M.left + (PW / 12) * i + PW / 24;
const monthLabel = (m: AnnualMonth) => `${MONTHS_FULL[Number(m.key.slice(5)) - 1]}/${m.key.slice(2, 4)}`;

/** No celular os gráficos rolam de lado (o texto ficaria pequeno demais se encolhesse). */
function ScrollX({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto print:overflow-visible">{children}</div>;
}

/** Grade horizontal com os valores do eixo (um eixo só, em reais). */
function Grid({ lo, hi, step, y }: { lo: number; hi: number; step: number; y: (v: number) => number }) {
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return (
    <g>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} className={v === 0 ? 'stroke-stone-400' : 'stroke-stone-200'} strokeWidth={1} />
          <text x={M.left - 6} y={y(v)} dy="0.32em" textAnchor="end" className="fill-stone-500 text-[10px] tabular">
            {v === 0 ? '0' : compactMoney(v)}
          </text>
        </g>
      ))}
    </g>
  );
}

function MonthAxis({ months }: { months: AnnualMonth[] }) {
  return (
    <g>
      {months.map((m, i) => (
        <text key={m.key} x={col(i)} y={H - 8} textAnchor="middle" className={cn('text-[10.5px]', m.future ? 'fill-stone-400' : 'fill-stone-600')}>
          {MONTH_SHORT[i]}
        </text>
      ))}
    </g>
  );
}

/** Entradas × saídas por mês: barras lado a lado; o previsto em aberto fica tracejado em cima. */
function FlowChart({ months }: { months: AnnualMonth[] }) {
  const { max, step } = niceScale(Math.max(...months.map((m) => Math.max(m.in + m.openIn, m.out + m.openOut))));
  const y = (v: number) => M.top + PH - (v / max) * PH;
  const bw = Math.min(16, (PW / 12) * 0.3);
  const bar = (x: number, base: number, v: number, cls: string, label: string, dashed?: boolean) =>
    v > 0 && (
      <rect
        x={x}
        y={y(base + v)}
        width={bw}
        height={Math.max(1, y(base) - y(base + v))}
        rx={dashed ? 0 : 1.5}
        className={cls}
        fillOpacity={dashed ? 0.25 : undefined}
        strokeDasharray={dashed ? '3 2' : undefined}
        strokeWidth={dashed ? 1 : 0}
        stroke={dashed ? 'currentColor' : undefined}
      >
        <title>{label}</title>
      </rect>
    );
  return (
    <ScrollX>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full min-w-[620px] print:min-w-0" role="img" aria-label="Entradas e saídas de cada mês" data-annual-flow>
      <Grid lo={0} hi={max} step={step} y={y} />
      {months.map((m, i) => {
        const xi = col(i) - bw - 1.5;
        const xo = col(i) + 1.5;
        return (
          <g key={m.key} data-month={m.key}>
            {bar(xi, 0, m.in, 'fill-success-solid', `${monthLabel(m)} · entradas: ${formatMoney(m.in)}`)}
            {bar(xi, m.in, m.openIn, 'fill-success-solid text-success-fg', `${monthLabel(m)} · a receber: ${formatMoney(m.openIn)}`, true)}
            {bar(xo, 0, m.out, 'fill-danger-solid', `${monthLabel(m)} · saídas: ${formatMoney(m.out)}`)}
            {bar(xo, m.out, m.openOut, 'fill-danger-solid text-danger-fg', `${monthLabel(m)} · a pagar: ${formatMoney(m.openOut)}`, true)}
          </g>
        );
      })}
      <MonthAxis months={months} />
    </svg>
      </ScrollX>
  );
}

/** Sobra de cada mês (acima/abaixo do zero) e a linha do caixa acumulado no ano. */
function ResultChart({ months }: { months: AnnualMonth[] }) {
  const done = months.filter((m) => !m.future);
  const values = [0, ...months.map((m) => (m.future ? m.openIn - m.openOut : m.result)), ...done.map((m) => m.cumulative)];
  const lo0 = Math.min(...values);
  const hi0 = Math.max(...values);
  const { step } = niceScale(hi0 - lo0 || 1);
  const lo = Math.floor(lo0 / step) * step;
  const hi = Math.max(step, Math.ceil(hi0 / step) * step);
  const y = (v: number) => M.top + PH - ((v - lo) / (hi - lo)) * PH;
  const bw = Math.min(22, (PW / 12) * 0.42);
  const last = done[done.length - 1];
  const points = done.map((m) => `${col(months.indexOf(m))},${y(m.cumulative)}`).join(' ');
  return (
    <ScrollX>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full min-w-[620px] print:min-w-0" role="img" aria-label="O que sobrou em cada mês e o caixa acumulado no ano" data-annual-result>
      <Grid lo={lo} hi={hi} step={step} y={y} />
      {months.map((m, i) => {
        const v = m.future ? Math.round((m.openIn - m.openOut) * 100) / 100 : m.result;
        if (v === 0) return null;
        const top = y(Math.max(0, v));
        const h = Math.max(1, Math.abs(y(v) - y(0)));
        return (
          <rect
            key={m.key}
            data-month={m.key}
            x={col(i) - bw / 2}
            y={top}
            width={bw}
            height={h}
            rx={m.future ? 0 : 1.5}
            className={v >= 0 ? 'fill-success-solid text-success-fg' : 'fill-danger-solid text-danger-fg'}
            fillOpacity={m.future ? 0.25 : undefined}
            stroke={m.future ? 'currentColor' : undefined}
            strokeDasharray={m.future ? '3 2' : undefined}
          >
            <title>{`${monthLabel(m)} · ${v >= 0 ? 'sobrou' : 'faltou'} ${formatMoney(Math.abs(v))}${m.future ? ' (previsto)' : ''}`}</title>
          </rect>
        );
      })}
      {done.length > 1 && <polyline points={points} fill="none" className="stroke-stone-800" strokeWidth={2} strokeLinejoin="round" />}
      {done.map((m) => (
        <circle key={m.key} cx={col(months.indexOf(m))} cy={y(m.cumulative)} r={3.5} className="fill-stone-800 stroke-white" strokeWidth={2}>
          <title>{`${monthLabel(m)} · caixa acumulado no ano: ${signedMoney(m.cumulative)}`}</title>
        </circle>
      ))}
      {last && (
        <text
          x={col(months.indexOf(last)) + (months.indexOf(last) > 9 ? -8 : 8)}
          y={y(last.cumulative) - 9}
          textAnchor={months.indexOf(last) > 9 ? 'end' : 'start'}
          className="fill-stone-800 text-[10.5px] font-semibold tabular"
        >
          {signedMoney(last.cumulative)}
        </text>
      )}
      <MonthAxis months={months} />
    </svg>
      </ScrollX>
  );
}

/** Barras horizontais por categoria (as 8 maiores; o resto em "Outras"). */
function CategoryBars({
  rows,
  total,
  name,
  tone,
  empty,
}: {
  rows: Array<{ id: string; value: number }>;
  total: number;
  name: (id: string) => string;
  tone: string;
  empty: string;
}) {
  if (rows.length === 0) return <p className="border-t border-stone-200 py-2 text-stone-500">{empty}</p>;
  const top = rows.slice(0, 8).map((r) => ({ label: name(r.id), value: r.value }));
  if (rows.length > 8) top.push({ label: `Outras (${rows.length - 8})`, value: sum(rows.slice(8).map((r) => r.value)) });
  const max = Math.max(...top.map((r) => r.value));
  return (
    <div className="grid gap-2" data-category-bars>
      {top.map((r) => (
        <div key={r.label} title={`${r.label}: ${formatMoney(r.value)} (${pct(r.value, total)})`}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-stone-700">{r.label}</span>
            <span className="whitespace-nowrap text-right tabular text-stone-700">
              {formatMoney(r.value)} <span className="text-stone-500">· {pct(r.value, total)}</span>
            </span>
          </div>
          <div className="mt-0.5 h-2 bg-stone-100">
            <div className={cn('h-full rounded-r-[1px]', tone)} style={{ width: `${Math.max(0.5, (r.value / max) * 100)}%` }} />
          </div>
        </div>
      ))}
      <div className="mt-1 flex justify-between border-t border-stone-300 pt-1.5 font-semibold">
        <span>Total</span>
        <span className="tabular">{formatMoney(total)}</span>
      </div>
    </div>
  );
}
