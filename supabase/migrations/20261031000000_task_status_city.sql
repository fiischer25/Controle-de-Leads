-- AIROS · Status de tarefa "Aguardando prefeitura"
-- A tarefa fica aguardando a aprovação da prefeitura: o sistema conta os dias para a etapa dela,
-- separados do tempo com o cliente (Tempo parado no projeto e no portal do cliente).
-- Inclui também "Aguardando cliente" (migração 20261030), para funcionar em qualquer ordem.
--
-- Como aplicar: Supabase → SQL Editor → cole este arquivo inteiro → Run.
-- Pode ser executado mais de uma vez sem problemas.

alter table public.tasks drop constraint if exists tasks_status_check;
alter table public.tasks add constraint tasks_status_check
  check (status in ('todo', 'doing', 'meeting', 'waiting', 'city', 'review', 'paused', 'done'));

-- Diagnóstico (Configurações → Banco de dados)
create or replace function public.airos_task_status_city()
returns integer
language sql
stable
as $$ select 1 $$;
grant execute on function public.airos_task_status_city() to authenticated;

create or replace function public.airos_task_status_waiting()
returns integer
language sql
stable
as $$ select 1 $$;
grant execute on function public.airos_task_status_waiting() to authenticated;

notify pgrst, 'reload schema';
