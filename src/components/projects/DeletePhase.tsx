// Excluir uma etapa inteira do projeto (todas as tarefas dela de uma vez), com confirmação.

import { MoreVertical } from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useToast } from '../../context/ToastContext';
import { totalMinutes } from '../../lib/domain';
import type { Project, Task } from '../../lib/types';
import { formatMinutes } from '../../lib/utils';
import { ConfirmDialog, IconButton, MenuItem, Popover } from '../ui';

/** Quem pode excluir a etapa: administrador, ou quem criou todas as tarefas dela (mesma regra da tarefa). */
// eslint-disable-next-line react-refresh/only-export-components
export function useCanDeletePhase() {
  const { isAdmin, me } = useData();
  return (tasks: Task[]) => tasks.length > 0 && (isAdmin || tasks.every((t) => t.created_by === me.id));
}

/** Menu "⋮" da etapa com a opção de excluir. */
export function PhaseMenu({ phase, onDelete }: { phase: string; onDelete: () => void }) {
  return (
    <Popover
      align="right"
      className="w-48"
      trigger={({ toggle }) => (
        <IconButton label={`Ações da etapa ${phase}`} size="xs" onClick={toggle}>
          <MoreVertical className="h-3.5 w-3.5" />
        </IconButton>
      )}
    >
      {(close) => (
        <MenuItem
          danger
          onClick={() => {
            close();
            onDelete();
          }}
        >
          Excluir etapa
        </MenuItem>
      )}
    </Popover>
  );
}

export function DeletePhaseDialog({ project, phase, tasks, onClose }: { project: Project; phase: string; tasks: Task[]; onClose: () => void }) {
  const { db, deleteTasks, updateProject, log } = useData();
  const toast = useToast();
  const ids = new Set(tasks.map((t) => t.id));
  const minutes = totalMinutes(db.time_entries.filter((e) => ids.has(e.task_id)));
  const n = tasks.length;
  return (
    <ConfirmDialog
      title="Excluir etapa?"
      danger
      confirmLabel={`Excluir etapa e ${n} ${n === 1 ? 'tarefa' : 'tarefas'}`}
      message={
        <>
          Excluir a etapa <b>{phase}</b> e {n === 1 ? 'a tarefa dela' : <>as {n} tarefas dela</>}? Vão junto os checklists, os comentários, os arquivos
          {minutes > 0 ? <> e as <b>{formatMinutes(minutes)}</b> lançadas</> : null}. Não dá para desfazer.
        </>
      }
      onClose={onClose}
      onConfirm={async () => {
        try {
          await deleteTasks(tasks.map((t) => t.id));
          // A etapa escolhida à mão na lista de projetos era esta: volta ao automático
          if (project.macro_stage === phase) await updateProject(project.id, { macro_stage: null });
          await log('project', project.id, 'phase_deleted', `excluiu a etapa “${phase}” de ${project.name} (${n} ${n === 1 ? 'tarefa' : 'tarefas'})`);
          toast.success(`Etapa ${phase} excluída.`);
        } catch (e) {
          toast.error(e);
        }
      }}
    />
  );
}
