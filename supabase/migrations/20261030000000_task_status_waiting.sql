-- AIROS · Status de tarefa "Aguardando cliente"
-- A tarefa fica com o cliente analisando: o sistema conta os dias para a etapa dela (Tempo parado
-- no projeto e "Tempo com você" no portal do cliente). Os períodos ficam em projects.client_waits.
--
-- Como aplicar: Supabase → SQL Editor → cole este arquivo inteiro → Run.
-- Pode ser executado mais de uma vez sem problemas. Já aceita também "Aguardando prefeitura" (city),
-- para não desfazer a migração 20261031 se for aplicada depois dela.

alter table public.tasks drop constraint if exists tasks_status_check;
alter table public.tasks add constraint tasks_status_check
  check (status in ('todo', 'doing', 'meeting', 'waiting', 'city', 'review', 'paused', 'done'));

-- Diagnóstico (Configurações → Banco de dados): a função existe quando esta atualização foi aplicada
create or replace function public.airos_task_status_waiting()
returns integer
language sql
stable
as $$ select 1 $$;

grant execute on function public.airos_task_status_waiting() to authenticated;

notify pgrst, 'reload schema';
