import { useState } from 'react';
import { Plus, Scale, Upload } from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { SWATCHES } from '../../lib/constants';
import type { FinanceAccount, FinanceAccountKind } from '../../lib/types';
import { cn, formatDate, formatMoney, today } from '../../lib/utils';
import { balanceAdjustment } from '../../lib/finance';
import { SALARY_CATEGORY } from '../../lib/payroll';
import { Badge, Button, ConfirmDialog, Field, Input, Modal, Segmented, Select, Switch } from '../ui';
import { MoneyInput } from './MoneyInput';
import { ACCOUNT_KIND_LABEL, useFinance } from './useFinance';

/** Contas do escritório (banco, caixa, cartão…) com o saldo de cada uma. */
export function FinanceAccounts({ onImport }: { onImport: (accountId?: string) => void }) {
  const fin = useFinance();
  const { db } = useData();
  const [editing, setEditing] = useState<FinanceAccount | 'new' | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  const used = (id: string) => db.finance_entries.filter((e) => e.account_id === id || e.to_account_id === id).length;

  return (
    <div>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <p className="text-[13px] text-muted">
          Saldo = saldo inicial + recebimentos − pagamentos ± transferências. No cartão de crédito, o saldo negativo é a fatura em aberto.
        </p>
        <span className="flex shrink-0 flex-wrap items-center gap-2">
          <Button variant="ghost" icon={<Upload className="h-4 w-4" strokeWidth={1.6} />} onClick={() => onImport()}>
            Importar extrato
          </Button>
          {fin.accounts.some((a) => a.active) && (
            <Button variant="accent" icon={<Scale className="h-4 w-4" strokeWidth={1.6} />} onClick={() => setAdjusting(true)}>
              Ajustar saldo
            </Button>
          )}
          <Button variant="primary" icon={<Plus className="h-4 w-4" strokeWidth={1.6} />} onClick={() => setEditing('new')}>
            Conta
          </Button>
        </span>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {fin.accounts.map((a) => {
          const balance = fin.balances[a.id] ?? 0;
          return (
            <li key={a.id}>
              <button
                type="button"
                onClick={() => setEditing(a)}
                className={cn('w-full rounded-[2px] border border-line bg-surface p-5 text-left shadow-card transition-shadow hover:shadow-md', !a.active && 'opacity-60')}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: a.color }} aria-hidden />
                    <span className="truncate text-[14px] font-medium text-ink">{a.name}</span>
                  </span>
                  {!a.active && <Badge>Arquivada</Badge>}
                </div>
                <div className="mt-1 text-[12.5px] text-faint">{ACCOUNT_KIND_LABEL[a.kind]}</div>
                <div className={cn('mt-4 font-display text-[26px] leading-8 tracking-[-0.02em] tabular', balance < 0 ? 'text-danger-fg' : 'text-ink')}>
                  {formatMoney(balance)}
                </div>
                <div className="mt-1 text-[12px] text-faint">
                  saldo inicial {formatMoney(a.opening_balance)} · {used(a.id)} {used(a.id) === 1 ? 'lançamento' : 'lançamentos'}
                </div>
              </button>
            </li>
          );
        })}
      </ul>
      {fin.accounts.length === 0 && <p className="py-6 text-[13px] text-faint">Nenhuma conta cadastrada.</p>}
      {adjusting && <AdjustBalanceModal onClose={() => setAdjusting(false)} />}
      {editing && <AccountModal account={editing === 'new' ? undefined : editing} usedCount={editing === 'new' ? 0 : used(editing.id)} onClose={() => setEditing(null)} />}
    </div>
  );
}

function AccountModal({ account, usedCount, onClose }: { account?: FinanceAccount; usedCount: number; onClose: () => void }) {
  const fin = useFinance();
  const toast = useToast();
  const [v, setV] = useState({
    name: account?.name ?? '',
    kind: account?.kind ?? ('banco' as FinanceAccountKind),
    opening_balance: account?.opening_balance ?? 0,
    color: account?.color ?? SWATCHES[fin.accounts.length % SWATCHES.length],
    active: account?.active ?? true,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const save = async () => {
    if (!v.name.trim()) return setError('Dê um nome à conta.');
    setBusy(true);
    try {
      await fin.saveAccount({ ...(account ? { id: account.id } : {}), ...v, name: v.name.trim() });
      toast.success(account ? 'Conta atualizada.' : 'Conta criada.');
      onClose();
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={account ? 'Editar conta' : 'Nova conta'}
      onClose={onClose}
      footer={
        <>
          {account && usedCount === 0 && (
            <Button variant="ghost" className="mr-auto text-danger-fg" onClick={() => setDeleting(true)}>
              Excluir
            </Button>
          )}
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" loading={busy} onClick={save}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome" required error={error} className="sm:col-span-2">
          <Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Ex.: Itaú PJ, Caixa do escritório" autoFocus />
        </Field>
        <Field label="Tipo">
          <Select value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as FinanceAccountKind })} aria-label="Tipo de conta">
            {(Object.keys(ACCOUNT_KIND_LABEL) as FinanceAccountKind[]).map((k) => (
              <option key={k} value={k}>
                {ACCOUNT_KIND_LABEL[k]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Saldo inicial" hint="Saldo no dia em que começou a usar o sistema.">
          <MoneyInput value={v.opening_balance} onChange={(n) => setV({ ...v, opening_balance: n ?? 0 })} allowNegative aria-label="Saldo inicial" />
        </Field>
        <Field label="Cor" className="sm:col-span-2">
          <div className="flex flex-wrap gap-2">
            {SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setV({ ...v, color: c })}
                aria-label={`Cor ${c}`}
                className={cn('h-6 w-6 rounded-sm ring-offset-2 ring-offset-surface', v.color === c && 'ring-2 ring-ink')}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </Field>
        {account && (
          <Switch
            className="sm:col-span-2"
            checked={v.active}
            onChange={(on) => setV({ ...v, active: on })}
            label="Conta em uso (arquivadas somem dos formulários, mas o histórico continua)"
          />
        )}
        {account && usedCount > 0 && (
          <p className="text-[12.5px] text-faint sm:col-span-2">Contas com lançamentos não podem ser excluídas; arquive se não usar mais.</p>
        )}
      </div>
      {deleting && account && (
        <ConfirmDialog
          title="Excluir conta?"
          danger
          confirmLabel="Excluir"
          message={account.name}
          onConfirm={async () => {
            try {
              await fin.deleteAccount(account.id);
              toast.success('Conta excluída.');
              onClose();
            } catch (e) {
              toast.error(e);
            }
          }}
          onClose={() => setDeleting(false)}
        />
      )}
    </Modal>
  );
}

/**
 * Ajustar saldo: informa o saldo real de uma conta; a diferença vira um lançamento pago (ex.:
 * retiradas de pró-labore que não foram lançadas), e o saldo passa a bater.
 */
function AdjustBalanceModal({ onClose }: { onClose: () => void }) {
  const fin = useFinance();
  const { db, me } = useData();
  const toast = useToast();
  const active = fin.accounts.filter((a) => a.active);
  const [accountId, setAccountId] = useState(active[0]?.id ?? '');
  const current = fin.balances[accountId] ?? 0;
  const others = Math.round((fin.totalBalance - current) * 100) / 100;
  // O que se informa: o total de todas as contas (o "Saldo em contas") ou só o saldo desta conta
  const [mode, setMode] = useState<'total' | 'conta'>('total');
  const [typed, setTyped] = useState<number | null>(null);
  const real = typed == null ? null : mode === 'total' ? Math.round((typed - others) * 100) / 100 : typed;
  const salary = fin.categories.find((c) => c.kind === 'despesa' && SALARY_CATEGORY.test(c.name));
  const people = db.profiles.filter((p) => p.active);
  const [memberId, setMemberId] = useState(me.id);
  const [date, setDate] = useState(today());
  const member = people.find((p) => p.id === memberId);
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const adj = real == null ? null : balanceAdjustment(current, real);
  const outflow = adj?.kind === 'despesa';
  const autoText = outflow ? `Pró-labore ${member?.name.split(' ')[0] ?? ''} (ajuste de saldo)`.replace('  ', ' ') : 'Ajuste de saldo';

  const save = async () => {
    if (!adj || !accountId) return;
    setBusy(true);
    try {
      await fin.createEntries(
        {
          kind: adj.kind,
          description: description.trim() || autoText,
          amount: adj.amount,
          due_date: date,
          paid_at: date,
          account_id: accountId,
          to_account_id: null,
          category_id: outflow ? (salary?.id ?? null) : null,
          client_id: null,
          project_id: null,
          document: null,
          notes:
            mode === 'total' && active.length > 1
              ? `Ajuste de saldo: o total em contas no sistema era ${formatMoney(fin.totalBalance)} e o real era ${formatMoney(typed!)}.`
              : `Ajuste de saldo: o sistema mostrava ${formatMoney(current)} e o saldo real era ${formatMoney(real!)}.`,
          ...(outflow && memberId ? { member_id: memberId } : {}),
        },
        'unica',
        1,
      );
      toast.success(
        mode === 'total' && active.length > 1
          ? `Saldo ajustado: ${formatMoney(typed!)} em contas.`
          : `Saldo ajustado: ${formatMoney(real!)} em ${fin.accountMap[accountId]?.name ?? 'conta'}.`,
      );
      onClose();
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Ajustar saldo"
      subtitle="Informe o saldo real que está no banco. A diferença vira um lançamento pago e o saldo passa a bater."
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" loading={busy} disabled={!adj} onClick={save}>
            Lançar ajuste
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2" data-adjust-balance>
        {active.length > 1 && (
          <Field label="Você sabe" className="sm:col-span-2">
            <Segmented
              options={[
                { id: 'total', label: 'O total em contas' },
                { id: 'conta', label: 'O saldo de uma conta' },
              ]}
              value={mode}
              onChange={setMode}
            />
          </Field>
        )}
        <Field label={mode === 'total' && active.length > 1 ? 'Lançar a diferença na conta' : 'Conta'}>
          <Select value={accountId} onChange={(e) => setAccountId(e.target.value)} aria-label="Conta do ajuste">
            {active.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label={mode === 'total' ? 'Saldo real em contas hoje' : 'Saldo real da conta hoje'}
          hint={mode === 'total' ? `No sistema: ${formatMoney(fin.totalBalance)} (todas as contas)` : `No sistema: ${formatMoney(current)}`}
        >
          <MoneyInput
            value={typed}
            onChange={setTyped}
            allowNegative
            aria-label={mode === 'total' ? 'Saldo real em contas' : 'Saldo real da conta'}
          />
        </Field>
        {adj && (
          <div className="rounded-[2px] border border-line bg-subtle px-4 py-3 text-[13px] sm:col-span-2" data-adjust-diff={adj.kind}>
            Diferença de <b className="tabular">{formatMoney(adj.amount)}</b>{' '}
            {outflow ? 'a menos: vira uma despesa paga (pró-labore).' : 'a mais: vira uma receita paga.'}
            <span className="mt-1 block text-faint">
              Saldo em contas fica <b className="tabular text-ink">{formatMoney(Math.round((others + real!) * 100) / 100)}</b>
              {active.length > 1 && <> · {fin.accountMap[accountId]?.name} fica {formatMoney(real!)}</>}.
            </span>
          </div>
        )}
        {outflow && (
          <Field label="Pró-labore de">
            <Select value={memberId} onChange={(e) => setMemberId(e.target.value)} aria-label="Pessoa do pró-labore">
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {adj && (
          <Field label="Data do lançamento" hint={`Entra nas contas de ${formatDate(date).slice(3)}`}>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value || today())} aria-label="Data do ajuste" />
          </Field>
        )}
        {adj && (
          <Field label="Descrição" className="sm:col-span-2">
            <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder={autoText} aria-label="Descrição do ajuste" />
          </Field>
        )}
        {outflow && !salary && (
          <p className="text-[12.5px] text-warning-fg sm:col-span-2">Não há categoria de pró-labore: o lançamento fica sem categoria.</p>
        )}
      </div>
    </Modal>
  );
}
