// Versão da função do portal do cliente instalada no banco (Supabase). 3 = com atas e documentos.
// Se as migrações do portal forem aplicadas fora de ordem (ou faltar a 20261029), a função fica
// antiga e o cliente não vê atas nem documentos: o sistema avisa o escritório.

import { useEffect, useState } from 'react';
import { backend } from './backend';
import type { SupabaseBackend } from './backend/supabase';

/** Versão atual (com atas e documentos). */
export const PORTAL_DB_VERSION = 3;

let cached: Promise<number | null> | null = null;

/** Versão instalada; 0 = função de versão ausente; null = não deu para saber (sem aviso). */
export function portalDbVersion(): Promise<number | null> {
  if (backend.mode !== 'supabase') return Promise.resolve(PORTAL_DB_VERSION);
  cached ??= (async () => {
    const b = backend as unknown as SupabaseBackend;
    try {
      if (await b.probeRpc('airos_portal_version', {})) return 0;
      return Number(await b.rpc('airos_portal_version', {})) || 0;
    } catch {
      return null;
    }
  })();
  return cached;
}

/** O portal no banco está desatualizado? (false enquanto verifica ou se não deu para saber) */
export function usePortalOutdated(): boolean {
  const [outdated, setOutdated] = useState(false);
  useEffect(() => {
    let alive = true;
    portalDbVersion().then((v) => alive && setOutdated(v != null && v < PORTAL_DB_VERSION));
    return () => {
      alive = false;
    };
  }, []);
  return outdated;
}
