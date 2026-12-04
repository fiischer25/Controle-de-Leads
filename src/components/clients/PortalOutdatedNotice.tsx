import { AlertTriangle } from 'lucide-react';
import { useData } from '../../context/DataContext';
import { usePortalOutdated } from '../../lib/portalDb';
import { cn } from '../../lib/utils';
import { Link } from 'react-router-dom';

/** Aviso: o banco tem a versão antiga do portal; o cliente não vê atas nem documentos. */
export function PortalOutdatedNotice({ className }: { className?: string }) {
  const { isAdmin } = useData();
  if (!usePortalOutdated()) return null;
  return (
    <div className={cn('flex gap-2.5 rounded-[2px] border border-danger-line bg-danger-bg px-3 py-2.5 text-[12.5px] leading-relaxed text-danger-fg', className)} data-portal-outdated>
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
      <div>
        <b className="font-semibold">O cliente ainda não vê atas nem documentos.</b> O banco está com a versão antiga do portal.{' '}
        {isAdmin ? (
          <>
            Aplique “Documentos do projeto no portal do cliente” em{' '}
            <Link to="/configuracoes?aba=banco" className="whitespace-nowrap font-medium underline underline-offset-2">
              Configurações → Banco de dados.
            </Link>
          </>
        ) : (
          'Peça ao administrador para aplicar a atualização do banco “Documentos do projeto no portal do cliente”.'
        )}
      </div>
    </div>
  );
}
