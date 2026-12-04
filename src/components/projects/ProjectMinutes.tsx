// Atas de reunião do projeto (aba "Atas"): data, assunto, participantes, assuntos tratados,
// decisões, próximos passos e o link do PDF. As visíveis aparecem para o cliente no portal.

import { useState, type ReactNode } from 'react';
import { ExternalLink, Eye, EyeOff, FileText, Pencil, Plus, Trash2 } from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { cleanUrl } from '../../lib/clientPortal';
import type { MeetingMinute, Project } from '../../lib/types';
import { cn, formatDate, nowIso, parseDate, today, uid } from '../../lib/utils';
import { PortalOutdatedNotice } from '../clients/PortalOutdatedNotice';
import { Button, ConfirmDialog, EmptyState, Field, IconButton, Input, Modal, Switch, Textarea } from '../ui';

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export function ProjectMinutes({ project, phase, clientName }: { project: Project; phase?: string; clientName?: string }) {
  const { updateProject, me, maps } = useData();
  const toast = useToast();
  const [editing, setEditing] = useState<MeetingMinute | 'new' | null>(null);
  const [removing, setRemoving] = useState<MeetingMinute | null>(null);
  const minutes = [...(project.meeting_minutes ?? [])].sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
  const client = maps.clients[project.client_id];
  const portalOn = !!client?.portal_enabled && !!client.portal_token;

  const saveAll = (next: MeetingMinute[]) => updateProject(project.id, { meeting_minutes: next });

  return (
    <div data-project-minutes>
      {portalOn && <PortalOutdatedNotice className="mb-4" />}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted">
          {portalOn ? 'As atas visíveis aparecem para o cliente no portal.' : 'As atas visíveis aparecem para o cliente quando ele tiver acesso ao portal.'}
        </p>
        <Button variant="primary" icon={<Plus className="h-4 w-4" strokeWidth={1.6} />} onClick={() => setEditing('new')}>
          Nova ata
        </Button>
      </div>

      {minutes.length === 0 ? (
        <EmptyState
          title="Nenhuma ata registrada"
          description="Registre o que foi conversado e decidido em cada reunião com o cliente."
          className="panel py-12"
        />
      ) : (
        <ol className="space-y-3">
          {minutes.map((m) => {
            const d = parseDate(m.date);
            const author = m.created_by ? maps.profiles[m.created_by] : null;
            return (
              <li key={m.id} className="panel !pb-4" data-minute={m.title}>
                <div className="flex gap-4">
                  <div className="flex w-16 shrink-0 flex-col items-center border-r border-line pr-4 text-center">
                    <span className="font-display text-[22px] font-semibold leading-none tabular">{d.getDate()}</span>
                    <span className="mt-1 whitespace-nowrap text-[11px] uppercase tracking-[0.06em] text-faint">
                      {MONTHS[d.getMonth()]} {String(d.getFullYear()).slice(2)}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-display text-[15.5px] font-semibold text-ink">{m.title}</h3>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-faint">
                          <span className={cn('inline-flex items-center gap-1', m.shared ? 'text-success-fg' : '')} data-minute-shared={m.shared ? 'sim' : 'nao'}>
                            {m.shared ? <Eye className="h-3.5 w-3.5" strokeWidth={1.8} /> : <EyeOff className="h-3.5 w-3.5" strokeWidth={1.8} />}
                            {m.shared ? 'Visível para o cliente' : 'Só para o escritório'}
                          </span>
                          {author && <span>por {author.name.split(' ')[0]}</span>}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {m.file_url && (
                          <a href={m.file_url} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-[2px] px-2 text-[12.5px] text-ink hover:bg-ink/5">
                            <FileText className="h-3.5 w-3.5" strokeWidth={1.8} /> PDF <ExternalLink className="h-3 w-3 text-faint" strokeWidth={1.8} />
                          </a>
                        )}
                        <IconButton label={`Editar ${m.title}`} size="sm" onClick={() => setEditing(m)}>
                          <Pencil className="h-3.5 w-3.5" strokeWidth={1.7} />
                        </IconButton>
                        <IconButton label={`Excluir ${m.title}`} size="sm" onClick={() => setRemoving(m)} className="hover:text-danger-fg">
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.7} />
                        </IconButton>
                      </div>
                    </div>
                    <div className="mt-3 grid gap-3 text-[13px] md:grid-cols-2">
                      <Block label="Participantes">{m.participants}</Block>
                      <Block label="Assuntos tratados">{m.topics}</Block>
                      <Block label="Decisões">{m.decisions}</Block>
                      <Block label="Próximos passos">{m.next_steps}</Block>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {editing && (
        <MinuteModal
          minute={editing === 'new' ? null : editing}
          defaults={{ title: phase ? `Reunião · ${phase}` : 'Reunião com o cliente', participants: clientName ? `${clientName}, ${me.name}` : me.name }}
          onClose={() => setEditing(null)}
          onSave={async (m) => {
            const exists = minutes.some((x) => x.id === m.id);
            await saveAll(exists ? minutes.map((x) => (x.id === m.id ? m : x)) : [...minutes, m]);
            toast.success(exists ? 'Ata atualizada.' : 'Ata registrada.');
          }}
          me={me.id}
        />
      )}
      {removing && (
        <ConfirmDialog
          title="Excluir ata"
          danger
          confirmLabel="Excluir"
          message={<>Excluir a ata <b>{removing.title}</b> de {formatDate(removing.date)}?</>}
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            try {
              await saveAll(minutes.filter((x) => x.id !== removing.id));
              toast.success('Ata excluída.');
            } catch (e) {
              toast.error(e);
            }
          }}
        />
      )}
    </div>
  );
}

function Block({ label, children }: { label: string; children: ReactNode }) {
  if (!children) return null;
  return (
    <div className="min-w-0">
      <div className="text-[11.5px] font-medium uppercase tracking-[0.06em] text-faint">{label}</div>
      <p className="mt-1 whitespace-pre-wrap break-words leading-relaxed text-stone-800">{children}</p>
    </div>
  );
}

function MinuteModal({
  minute,
  defaults,
  onClose,
  onSave,
  me,
}: {
  minute: MeetingMinute | null;
  defaults: { title: string; participants: string };
  onClose: () => void;
  onSave: (m: MeetingMinute) => Promise<void>;
  me: string;
}) {
  const toast = useToast();
  const [f, setF] = useState({
    date: minute?.date ?? today(),
    title: minute?.title ?? defaults.title,
    participants: minute?.participants ?? defaults.participants,
    topics: minute?.topics ?? '',
    decisions: minute?.decisions ?? '',
    next_steps: minute?.next_steps ?? '',
    file_url: minute?.file_url ?? '',
    shared: minute?.shared ?? true,
  });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const valid = f.date && f.title.trim();

  const submit = async () => {
    if (!valid) return;
    setBusy(true);
    try {
      const clean = (v: string) => v.trim() || null;
      await onSave({
        id: minute?.id ?? uid(),
        date: f.date,
        title: f.title.trim(),
        participants: clean(f.participants),
        topics: clean(f.topics),
        decisions: clean(f.decisions),
        next_steps: clean(f.next_steps),
        file_url: cleanUrl(f.file_url),
        shared: f.shared,
        created_by: minute?.created_by ?? me,
        created_at: minute?.created_at ?? nowIso(),
        updated_at: nowIso(),
      });
      onClose();
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={minute ? 'Editar ata' : 'Nova ata de reunião'}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" loading={busy} disabled={!valid} onClick={submit}>
            {minute ? 'Salvar' : 'Registrar ata'}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-[160px_1fr]">
          <Field label="Data">
            <Input type="date" value={f.date} onChange={set('date')} required />
          </Field>
          <Field label="Assunto">
            <Input value={f.title} onChange={set('title')} placeholder="Ex.: Apresentação do estudo preliminar" required />
          </Field>
        </div>
        <Field label="Participantes">
          <Input value={f.participants} onChange={set('participants')} placeholder="Cliente, arquiteto, engenheiro…" />
        </Field>
        <Field label="Assuntos tratados">
          <Textarea value={f.topics} onChange={set('topics')} rows={4} placeholder="O que foi apresentado e conversado" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Decisões">
            <Textarea value={f.decisions} onChange={set('decisions')} rows={4} placeholder="O que ficou aprovado ou definido" />
          </Field>
          <Field label="Próximos passos">
            <Textarea value={f.next_steps} onChange={set('next_steps')} rows={4} placeholder="Quem faz o quê e até quando" />
          </Field>
        </div>
        <Field label="Ata em PDF (opcional)">
          <Input value={f.file_url} onChange={set('file_url')} placeholder="Link do arquivo no OneDrive" />
        </Field>
        <Switch checked={f.shared} onChange={(v) => setF({ ...f, shared: v })} label="Visível para o cliente no portal" />
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
