// Pasta do cliente (OneDrive) do projeto: o link vira o botão "Abrir arquivos do projeto" no
// portal do cliente.

import { useState } from 'react';
import { ExternalLink, FolderOpen } from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { cleanUrl, isOneDriveUrl } from '../../lib/clientPortal';
import type { Client, Project } from '../../lib/types';
import { ActionLink, Button, Input, SectionHeader } from '../ui';

export function ClientFilesSection({ project, client }: { project: Project; client: Client | undefined }) {
  const { updateProject, can } = useData();
  const toast = useToast();
  const current = project.client_files_url?.trim() || '';
  const [editing, setEditing] = useState(!current);
  const [value, setValue] = useState(current);
  const [busy, setBusy] = useState(false);

  const save = async (url: string | null) => {
    setBusy(true);
    try {
      await updateProject(project.id, { client_files_url: url });
      toast.success(url ? 'Pasta do cliente salva.' : 'Pasta do cliente removida.');
      setEditing(!url);
      setValue(url ?? '');
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  const typed = cleanUrl(value);
  const portalOn = !!client?.portal_enabled && !!client.portal_token;

  return (
    <section aria-labelledby="info-pasta" className="panel" data-client-files>
      <SectionHeader
        id="info-pasta"
        title="Pasta do cliente"
        aside={current && !editing ? <ActionLink muted onClick={() => setEditing(true)}>Alterar</ActionLink> : undefined}
      />
      {current && !editing ? (
        <div className="border-t border-hairline py-3">
          <a href={cleanUrl(current)!} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-body text-ink hover:underline" data-client-files-link>
            <FolderOpen className="h-4 w-4 shrink-0" strokeWidth={1.7} />
            <span className="min-w-0 flex-1 truncate">{isOneDriveUrl(current) ? 'Pasta no OneDrive' : current.replace(/^https?:\/\//, '')}</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-faint" strokeWidth={1.8} />
          </a>
          <p className="mt-2 text-[12.5px] text-faint">Aparece para o cliente como o botão “Abrir arquivos do projeto” no portal.</p>
        </div>
      ) : (
        <form
          className="border-t border-hairline py-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (typed) void save(typed);
          }}
        >
          <label htmlFor="client-files-url" className="text-[12.5px] text-faint">
            Link da pasta no OneDrive
          </label>
          <div className="mt-1 flex gap-2">
            <Input id="client-files-url" value={value} onChange={(e) => setValue(e.target.value)} placeholder="https://1drv.ms/f/…" className="h-8" />
            <Button size="sm" type="submit" variant="primary" loading={busy} disabled={!typed}>
              Salvar
            </Button>
          </div>
          {typed && !isOneDriveUrl(typed) && <p className="mt-1.5 text-[12.5px] text-warning-fg">Este link não parece ser do OneDrive. Confira se a pasta está compartilhada.</p>}
          <p className="mt-2 text-[12.5px] leading-relaxed text-faint">
            No OneDrive: botão direito na pasta → Compartilhar → “Qualquer pessoa com o link pode ver” → Copiar link. O cliente vê um botão para abrir a pasta.
          </p>
          {current && (
            <div className="mt-2 flex gap-4">
              <ActionLink muted onClick={() => { setValue(current); setEditing(false); }}>
                Cancelar
              </ActionLink>
              <ActionLink muted onClick={() => void save(null)}>
                Remover pasta
              </ActionLink>
            </div>
          )}
        </form>
      )}
      {client && can('comercial') && (
        <div className="border-t border-hairline py-3 text-[12.5px] text-faint" data-portal-state={portalOn ? 'ativo' : 'inativo'}>
          {portalOn ? 'Portal do cliente ativo.' : 'O cliente ainda não tem acesso ao portal.'}{' '}
          <ActionLink to={`/clientes/${client.id}`} muted className="text-[12.5px] underline underline-offset-2">
            {portalOn ? 'Ver link' : 'Criar acesso'}
          </ActionLink>
        </div>
      )}
    </section>
  );
}
