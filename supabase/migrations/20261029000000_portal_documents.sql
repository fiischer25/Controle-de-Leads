-- AIROS · Documentos do projeto no portal do cliente
-- Tudo o que for anexado em Projeto → Informações → Documentos aparece para o cliente no portal,
-- junto das atas. O cliente não faz login: ele só consegue abrir os arquivos que estão anexados a
-- um projeto dele, e só enquanto o portal do cliente estiver ativo (desativar corta o acesso).
--
-- Como aplicar: Supabase → SQL Editor → cole este arquivo inteiro → Run.
-- Pode ser executado mais de uma vez sem problemas.

-- Colunas usadas (criadas também pelas migrações 20261017, 20261024, 20261025, 20261027 e 20261028)
alter table public.projects add column if not exists attachments jsonb not null default '[]'::jsonb;
alter table public.projects add column if not exists meeting_minutes jsonb not null default '[]'::jsonb;
alter table public.projects add column if not exists client_files_url text;
alter table public.projects add column if not exists macro_stage text;
alter table public.projects add column if not exists client_waits jsonb not null default '[]'::jsonb;
alter table public.clients add column if not exists portal_token text;
alter table public.clients add column if not exists portal_enabled boolean not null default false;
alter table public.clients add column if not exists portal_finance boolean not null default true;
alter table public.clients add column if not exists portal_viewed_at timestamptz;
create unique index if not exists clients_portal_token_key on public.clients (portal_token) where portal_token is not null;

-- A função client_portal é a mesma (completa) nas migrações 20261027, 20261028 e 20261029:
-- aplicar qualquer uma delas, em qualquer ordem, deixa o portal com atas e documentos.
create or replace function public.client_portal(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  c public.clients;
  pids uuid[];
begin
  if p_token is null or length(p_token) < 24 then
    return null;
  end if;
  select * into c from public.clients where portal_token = p_token and portal_enabled;
  if not found then
    return null;
  end if;

  update public.clients set portal_viewed_at = now() where id = c.id;

  select coalesce(array_agg(id), '{}') into pids
  from public.projects where client_id = c.id and status <> 'cancelado';

  return jsonb_build_object(
    'office', (select jsonb_build_object('office_name', office_name, 'logo_url', logo_url) from public.app_settings where id = 'office'),
    'client', jsonb_build_object('name', c.name, 'finance', c.portal_finance),
    'projects', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'code', p.code, 'name', p.name, 'type', t.name, 'status', p.status,
        'macro_stage', p.macro_stage, 'client_waits', p.client_waits,
        'start_date', p.start_date, 'due_date', p.due_date, 'completed_at', p.completed_at,
        'site_city', p.site_city, 'client_files_url', p.client_files_url,
        -- Atas visíveis para o cliente (sem quem escreveu)
        'minutes', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', m->>'id', 'date', m->>'date', 'title', m->>'title', 'participants', m->>'participants',
            'topics', m->>'topics', 'decisions', m->>'decisions', 'next_steps', m->>'next_steps', 'file_url', m->>'file_url'
          ) order by m->>'date' desc)
          from jsonb_array_elements(coalesce(p.meeting_minutes, '[]'::jsonb)) m
          where coalesce((m->>'shared')::boolean, true)
        ), '[]'::jsonb),
        -- Documentos do projeto (Informações → Documentos), sem quem anexou
        'documents', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', a->>'id', 'name', a->>'name', 'path', a->>'path', 'size', a->'size',
            'type', a->>'type', 'uploaded_at', a->>'uploaded_at'
          ) order by a->>'uploaded_at' desc)
          from jsonb_array_elements(coalesce(p.attachments, '[]'::jsonb)) a
          where a->>'path' is not null
        ), '[]'::jsonb)
      ) order by p.start_date desc)
      from public.projects p
      left join public.project_types t on t.id = p.project_type_id
      where p.id = any(pids)
    ), '[]'::jsonb),
    'tasks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'project_id', k.project_id, 'phase', k.phase, 'status', k.status, 'position', k.position,
        'start_date', k.start_date, 'due_date', k.due_date, 'completed_at', k.completed_at
      ))
      from public.tasks k
      where k.project_id = any(pids)
    ), '[]'::jsonb),
    'entries', case when c.portal_finance then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'description', e.description, 'amount', e.amount, 'due_date', e.due_date,
        'paid_at', e.paid_at, 'installment', e.installment, 'installments', e.installments,
        'project_id', e.project_id
      ) order by e.due_date)
      from public.finance_entries e
      where e.kind = 'receita' and (e.client_id = c.id or e.project_id = any(pids))
    ), '[]'::jsonb) else '[]'::jsonb end
  );
end;
$$;


revoke all on function public.client_portal(text) from public;
grant execute on function public.client_portal(text) to anon, authenticated;

-- Versão da função do portal (3 = com atas e documentos). Usada no diagnóstico do Banco de dados
-- para avisar quando a função ficou antiga (ex.: migrações aplicadas fora de ordem).
create or replace function public.airos_portal_version()
returns int
language sql
stable
security definer
set search_path = public
as $$
  select case
    when pg_get_functiondef('public.client_portal(text)'::regprocedure) like '%''documents''%' then 3
    when pg_get_functiondef('public.client_portal(text)'::regprocedure) like '%''minutes''%' then 2
    else 1
  end;
$$;
grant execute on function public.airos_portal_version() to anon, authenticated;

-- O arquivo é um documento de um projeto (não cancelado) de cliente com o portal ativo?
create or replace function public.portal_file_allowed(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.projects p
    join public.clients c on c.id = p.client_id
    where c.portal_enabled
      and c.portal_token is not null
      and p.status <> 'cancelado'
      and p_name like 'projetos/' || p.id::text || '/%'
      and p.attachments @> jsonb_build_array(jsonb_build_object('path', p_name))
  );
$$;
revoke all on function public.portal_file_allowed(text) from public;
grant execute on function public.portal_file_allowed(text) to anon, authenticated;

-- Link temporário (5 min) para o cliente abrir o documento, sem login
drop policy if exists airos_task_files_portal_select on storage.objects;
create policy airos_task_files_portal_select on storage.objects for select to anon
  using (bucket_id = 'task-files' and name like 'projetos/%' and public.portal_file_allowed(name));

notify pgrst, 'reload schema';
