-- M3ak — si la fabrication échoue (PDF non créé ou non déposé), rien ne doit rester : le numéro réservé est supprimé.
-- Refusé dès que le PDF est enregistré (le document existe alors réellement).

create or replace function public.cancel_late_notice(p_notice_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n public.late_notices%rowtype;
begin
  select * into v_n from public.late_notices where id = p_notice_id and issued_by = auth.uid();
  if v_n.id is null or auth.uid() is null then return; end if;
  if exists (select 1 from public.rental_documents d where d.kind = 'notice' and d.ref_id = v_n.id) then raise exception 'notice_has_document'; end if;
  delete from public.late_notices where id = v_n.id;
end;
$$;
revoke all on function public.cancel_late_notice(uuid) from public, anon;
grant execute on function public.cancel_late_notice(uuid) to authenticated;

create or replace function public.cancel_non_return_file(p_file_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n public.non_return_files%rowtype;
begin
  select * into v_n from public.non_return_files where id = p_file_id and issued_by = auth.uid();
  if v_n.id is null or auth.uid() is null then return; end if;
  if exists (select 1 from public.rental_documents d where d.kind = 'file_cover' and d.ref_id = v_n.id) then raise exception 'file_has_document'; end if;
  delete from public.non_return_files where id = v_n.id;
end;
$$;
revoke all on function public.cancel_non_return_file(uuid) from public, anon;
grant execute on function public.cancel_non_return_file(uuid) to authenticated;
