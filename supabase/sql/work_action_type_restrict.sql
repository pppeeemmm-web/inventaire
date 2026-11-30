-- A Production column that still holds tasks cannot be deleted — the database says so, not only the door
-- (TODO §2 « Four database rules » n° 3, Pem « fix now » 2026-11-30).
--
-- Live 2026-11-30: work_action.action_type_id → work_action_type(id) ON DELETE CASCADE: a delete that skipped
-- `deleteActionType` (app/atelier/works/production-type-actions.ts), or a race between its count and its delete, erased
-- the column's tasks with it. Now RESTRICT: the delete is refused (23503) while any task points to the column. The door
-- keeps its count check (it explains the refusal) and maps a 23503 to « in_use ».
-- studio_task.work_action_type_id stays ON DELETE SET NULL (a studio task only loses its label).

begin;

alter table public.work_action
  drop constraint work_action_action_type_id_fkey,
  add constraint work_action_action_type_id_fkey
    foreign key (action_type_id) references public.work_action_type(id) on delete restrict;

commit;
