// Portal do cliente, na ficha do cliente: criar o acesso (link secreto, sem senha), copiar, abrir,
// mandar pelo WhatsApp, mostrar ou não as parcelas, trocar o link e desativar.

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, ExternalLink, FolderOpen, MessageCircle, RefreshCw } from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { useBranding } from '../../context/BrandingContext';
import { newPortalToken, portalUrl } from '../../lib/clientPortal';
import type { Client, Project } from '../../lib/types';
import { digitsOnly, formatDateTime } from '../../lib/utils';
import { ActionLink, Button, ConfirmDialog, Input, SectionHeader, Switch } from '../ui';
import { PortalOutdatedNotice } from './PortalOutdatedNotice';

export function ClientPortalSection({ client, projects }: { client: Client; projects: Project[] }) {
  const { updateClient } = useData();
  const { office_name } = useBranding();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<'novo' | 'desativar' | null>(null);
  const [copied, setCopied] = useState(false);
  const enabled = !!client.portal_enabled && !!client.portal_token;
  const url = client.portal_token ? portalUrl(client.portal_token, window.location.origin) : '';
  const visible = projects.filter((p) => p.status !== 'cancelado');
  const withFolder = visible.filter((p) => p.client_files_url?.trim());

  const save = async (patch: Partial<Client>, ok?: string) => {
    setBusy(true);
    try {
      await updateClient(client.id, patch);
      if (ok) toast.success(ok);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.info('Selecione o link e copie.');
    }
  };

  const firstName = client.name.trim().split(/\s+/)[0];
  const message = `Olá, ${firstName}! Aqui você acompanha seu projeto com a ${office_name} (etapas, andamento e arquivos): ${url}`;
  const phone = digitsOnly(client.phone);

  return (
    <section aria-labelledby="portal" className="panel" data-client-portal-admin>
      <SectionHeader
        id="portal"
        title="Portal do cliente"
        aside={enabled ? <span className="text-[12.5px] font-medium text-success-fg">Ativo</span> : <span className="text-[12.5px] text-faint">Desativado</span>}
      />
      {enabled && <PortalOutdatedNotice className="mb-3" />}
      {!enabled ? (
        <div className="border-t border-hairline py-4">
          <p className="text-[13px] leading-relaxed text-muted">
            Um link só deste cliente, sem senha, para ele acompanhar os projetos: etapas, andamento, prazo, a pasta de arquivos (OneDrive) e as parcelas.
          </p>
          <Button
            variant="primary"
            size="sm"
            className="mt-3"
            loading={busy}
            onClick={() => save({ portal_token: client.portal_token || newPortalToken(), portal_enabled: true, portal_finance: client.portal_finance ?? true }, 'Acesso do cliente criado.')}
          >
            {client.portal_token ? 'Reativar acesso' : 'Criar acesso'}
          </Button>
        </div>
      ) : (
        <div className="border-t border-hairline py-4">
          <label htmlFor="portal-link" className="text-[12.5px] text-faint">
            Link do cliente
          </label>
          <Input id="portal-link" readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="mt-1 h-8 text-[12.5px]" data-portal-link />
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="primary" onClick={copy} icon={copied ? <Check className="h-3.5 w-3.5" strokeWidth={2} /> : <Copy className="h-3.5 w-3.5" strokeWidth={1.8} />}>
              {copied ? 'Copiado' : 'Copiar link'}
            </Button>
            <a href={url} target="_blank" rel="noreferrer">
              <Button size="sm" icon={<ExternalLink className="h-3.5 w-3.5" strokeWidth={1.8} />}>
                Abrir
              </Button>
            </a>
            {phone && (
              <a href={`https://wa.me/55${phone}?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">
                <Button size="sm" variant="ghost" icon={<MessageCircle className="h-3.5 w-3.5" strokeWidth={1.8} />}>
                  WhatsApp
                </Button>
              </a>
            )}
          </div>
          <Switch
            className="mt-4 text-[13px]"
            checked={client.portal_finance ?? true}
            disabled={busy}
            onChange={(v) => save({ portal_finance: v }, v ? 'O cliente vê as parcelas.' : 'Parcelas escondidas do cliente.')}
            label="Mostrar parcelas e pagamentos"
          />
          <p className="mt-3 text-[12.5px] text-faint" data-portal-viewed>
            {client.portal_viewed_at ? `Aberto pelo cliente em ${formatDateTime(client.portal_viewed_at)}` : 'O cliente ainda não abriu o link.'}
          </p>
        </div>
      )}

      {visible.length > 0 && (
        <div className="border-t border-hairline py-3">
          <div className="text-[12.5px] text-faint">Pasta de arquivos (OneDrive) · {withFolder.length} de {visible.length}</div>
          <ul className="mt-1.5 space-y-1">
            {visible.map((p) => {
              const has = !!p.client_files_url?.trim();
              return (
                <li key={p.id} className="flex items-center gap-2 text-[13px]" data-portal-folder={has ? 'sim' : 'nao'}>
                  <FolderOpen className={has ? 'h-3.5 w-3.5 shrink-0 text-ink' : 'h-3.5 w-3.5 shrink-0 text-stone-300'} strokeWidth={1.8} />
                  <span className="min-w-0 flex-1 truncate text-stone-700">{p.name}</span>
                  <Link to={`/projetos/${p.id}?aba=informacoes`} className="shrink-0 text-[12.5px] text-faint hover:text-ink hover:underline">
                    {has ? 'Alterar' : 'Adicionar'}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {client.portal_token && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-hairline py-3">
          <ActionLink muted onClick={() => setConfirm('novo')}>
            <RefreshCw className="mr-1 inline h-3 w-3" strokeWidth={1.8} />
            Gerar novo link
          </ActionLink>
          {enabled && (
            <ActionLink muted onClick={() => setConfirm('desativar')}>
              Desativar acesso
            </ActionLink>
          )}
        </div>
      )}

      {confirm && (
        <ConfirmDialog
          title={confirm === 'novo' ? 'Gerar novo link' : 'Desativar acesso'}
          danger={confirm === 'desativar'}
          confirmLabel={confirm === 'novo' ? 'Gerar novo link' : 'Desativar'}
          message={
            confirm === 'novo'
              ? 'O link atual deixa de funcionar. Depois, envie o novo link ao cliente.'
              : 'O cliente não consegue mais abrir o portal. Você pode reativar depois com o mesmo link.'
          }
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            if (confirm === 'novo') await save({ portal_token: newPortalToken(), portal_enabled: true }, 'Novo link gerado. O anterior não funciona mais.');
            else await save({ portal_enabled: false }, 'Acesso do cliente desativado.');
          }}
        />
      )}
    </section>
  );
}
