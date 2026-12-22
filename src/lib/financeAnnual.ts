import type { FinanceEntry } from './types';

const cents = (v: number) => Math.round(v * 100);
const reais = (c: number) => c / 100;

export interface AnnualMonth {
  /** AAAA-MM */
  key: string;
  /** Recebido no mês (data do recebimento). */
  in: number;
  /** Pago no mês (data do pagamento). */
  out: number;
  /** in − out: o que sobrou e foi para o caixa (negativo: saiu do caixa). */
  result: number;
  /** Soma das sobras de janeiro até este mês. */
  cumulative: number;
  /** Ainda a receber / a pagar com vencimento no mês (só no mês atual e nos próximos). */
  openIn: number;
  openOut: number;
  /** Mês depois do atual (só previsão). */
  future: boolean;
}

export interface AnnualReport {
  year: number;
  months: AnnualMonth[];
  totals: { in: number; out: number; result: number; openIn: number; openOut: number };
  /** Melhor e pior mês pela sobra (só meses com movimento, até o atual). */
  best: AnnualMonth | null;
  worst: AnnualMonth | null;
  /** Receitas e despesas pagas no ano por categoria (id → valor), maiores primeiro. */
  income: Array<{ id: string; value: number }>;
  expense: Array<{ id: string; value: number }>;
}

/**
 * Relatório anual pelo regime de caixa: entradas e saídas de cada mês pela data em que foram
 * recebidas ou pagas (como no relatório do mês). Transferências entre contas não entram. Do mês
 * atual em diante, o que ainda está em aberto aparece à parte como previsto.
 */
export function annualReport(entries: FinanceEntry[], year: number, today: string): AnnualReport {
  const current = today.slice(0, 7);
  const acc = Array.from({ length: 12 }, () => ({ in: 0, out: 0, openIn: 0, openOut: 0 }));
  const inc: Record<string, number> = {};
  const exp: Record<string, number> = {};
  const y = String(year);
  for (const e of entries) {
    if (e.kind === 'transferencia') continue;
    const v = cents(e.amount);
    const isIn = e.kind === 'receita';
    if (e.paid_at && e.paid_at.slice(0, 4) === y) {
      const m = acc[Number(e.paid_at.slice(5, 7)) - 1];
      if (isIn) m.in += v;
      else m.out += v;
      const cat = e.category_id ?? '';
      const map = isIn ? inc : exp;
      map[cat] = (map[cat] ?? 0) + v;
    } else if (!e.paid_at && e.due_date.slice(0, 4) === y && e.due_date.slice(0, 7) >= current) {
      const m = acc[Number(e.due_date.slice(5, 7)) - 1];
      if (isIn) m.openIn += v;
      else m.openOut += v;
    }
  }
  let running = 0;
  const months: AnnualMonth[] = acc.map((m, i) => {
    const key = `${y}-${String(i + 1).padStart(2, '0')}`;
    running += m.in - m.out;
    return {
      key,
      in: reais(m.in),
      out: reais(m.out),
      result: reais(m.in - m.out),
      cumulative: reais(running),
      openIn: reais(m.openIn),
      openOut: reais(m.openOut),
      future: key > current,
    };
  });
  const total = (pick: (m: (typeof acc)[number]) => number) => reais(acc.reduce((s, m) => s + pick(m), 0));
  const moved = months.filter((m) => !m.future && (m.in !== 0 || m.out !== 0));
  const byResult = [...moved].sort((a, b) => b.result - a.result);
  const list = (map: Record<string, number>) =>
    Object.entries(map)
      .map(([id, c]) => ({ id, value: reais(c) }))
      .sort((a, b) => b.value - a.value);
  return {
    year,
    months,
    totals: {
      in: total((m) => m.in),
      out: total((m) => m.out),
      result: total((m) => m.in - m.out),
      openIn: total((m) => m.openIn),
      openOut: total((m) => m.openOut),
    },
    best: byResult[0] ?? null,
    worst: byResult.length > 1 ? byResult[byResult.length - 1] : null,
    income: list(inc),
    expense: list(exp),
  };
}

/** Valor curto para eixos e rótulos: "12,5 mil", "1,2 mi", "850". */
export function compactMoney(v: number): string {
  const a = Math.abs(v);
  const sign = v < 0 ? '−' : '';
  const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: n < 10 ? 1 : 0 });
  if (a >= 1e6) return `${sign}${fmt(a / 1e6)} mi`;
  if (a >= 1e3) return `${sign}${fmt(a / 1e3)} mil`;
  return `${sign}${Math.round(a)}`;
}

/** Escala "bonita" para o eixo: máximo arredondado e as marcas (0 incluso). */
export function niceScale(max: number, ticks = 4): { max: number; step: number } {
  if (max <= 0) return { max: 1, step: 1 / ticks };
  const raw = max / ticks;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * pow).find((s) => s >= raw)!;
  return { max: step * Math.ceil(max / step), step };
}
