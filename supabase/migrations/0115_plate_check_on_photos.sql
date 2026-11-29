-- M3AK — « est-ce la bonne voiture ? » vérifié DÈS LA PRISE DE VUE, pas seulement à l'analyse.
--  * inspection_v2_photos.plate_read / plate_check : plaque lue par l'IA sur la photo, et son verdict face à la plaque de la voiture de la location
--    (match = bonne voiture, close = un chiffre de différence, lecture probablement erronée, mismatch = peut-être une autre voiture). Posés par le serveur.
--  * inspections.plate_override : un membre de l'agence a CONFIRMÉ que c'est bien la bonne voiture malgré l'alerte (plaque mal lue, plaque changée…).
--    L'analyse n'est alors plus refusée pour « plaque différente ». Action inscrite au journal d'activité.
alter table public.inspection_v2_photos add column if not exists plate_read text;
alter table public.inspection_v2_photos add column if not exists plate_check text;
alter table public.inspection_v2_photos drop constraint if exists inspection_v2_photos_plate_check_check;
alter table public.inspection_v2_photos add constraint inspection_v2_photos_plate_check_check check (plate_check is null or plate_check in ('match', 'close', 'mismatch'));
alter table public.inspections add column if not exists plate_override boolean not null default false;

create or replace function public.confirm_plate_override(p_inspection_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v_label text;
begin
  if not public.can_access_inspection(p_inspection_id) then
    raise exception 'not_allowed';
  end if;
  select i.agency_id, i.vehicle_id, i.etat into r from public.inspections i where i.id = p_inspection_id;
  if r.agency_id is null then raise exception 'inspection_not_found'; end if;
  if r.etat = 'signee' then raise exception 'invalid_state'; end if;
  update public.inspections set plate_override = true where id = p_inspection_id;
  select marque || ' ' || modele into v_label from public.vehicles where id = r.vehicle_id;
  perform public.audit_event(r.agency_id, 'inspection_plate_override', v_label, jsonb_build_object('inspection_id', p_inspection_id));
end;
$$;
revoke all on function public.confirm_plate_override(uuid) from public, anon;
grant execute on function public.confirm_plate_override(uuid) to authenticated;
