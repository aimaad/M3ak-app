-- Étape 2 : marquer un dommage « payé par le locataire » ou « réparé ». Réservé au propriétaire et au responsable de flotte, côté serveur.
--  * deux fonctions (set_damage_paid, set_damage_repaired) : seule voie pour changer ces champs ;
--  * un garde-fou : une modification directe de ces colonnes (par l'API) est refusée, même pour un membre de l'agence ;
--  * damage_deposit_covered : quels dommages la caution a déjà couverts (décompte validé) ; renvoie des identifiants, jamais de montant.

create or replace function public.vehicle_damages_guard()
returns trigger
language plpgsql
as $$
begin
  if (new.paid_by_renter is distinct from old.paid_by_renter
      or new.paid_at is distinct from old.paid_at
      or new.paid_recorded_by is distinct from old.paid_recorded_by
      or new.paid_note is distinct from old.paid_note
      or new.repaired_at is distinct from old.repaired_at
      or new.repaired_by is distinct from old.repaired_by
      or new.repair_note is distinct from old.repair_note
      or new.statut is distinct from old.statut)
     and coalesce(current_setting('m3ak.damage_status', true), '') <> '1' then
    raise exception 'damage_status_locked' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists vehicle_damages_guard on public.vehicle_damages;
create trigger vehicle_damages_guard before update on public.vehicle_damages
  for each row execute function public.vehicle_damages_guard();

create or replace function public.set_damage_paid(p_damage uuid, p_paid boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_damage public.vehicle_damages%rowtype;
begin
  select * into v_damage from public.vehicle_damages where id = p_damage;
  if not found or not public.is_agency_manager(v_damage.agency_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_damage.attribution <> 'location' then
    raise exception 'no_renter_to_bill' using errcode = '22023';
  end if;
  perform set_config('m3ak.damage_status', '1', true);
  update public.vehicle_damages
     set paid_by_renter = p_paid,
         paid_at = case when p_paid then now() else null end,
         paid_recorded_by = case when p_paid then auth.uid() else null end,
         paid_note = case when p_paid then nullif(btrim(coalesce(p_note, '')), '') else null end
   where id = p_damage;
end;
$$;

create or replace function public.set_damage_repaired(p_damage uuid, p_repaired boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_damage public.vehicle_damages%rowtype;
begin
  select * into v_damage from public.vehicle_damages where id = p_damage;
  if not found or not public.is_agency_manager(v_damage.agency_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform set_config('m3ak.damage_status', '1', true);
  update public.vehicle_damages
     set statut = case when p_repaired then 'repare' else 'actif' end,
         repaired_at = case when p_repaired then now() else null end,
         repaired_by = case when p_repaired then auth.uid() else null end,
         repair_note = case when p_repaired then nullif(btrim(coalesce(p_note, '')), '') else null end
   where id = p_damage;
end;
$$;

-- Dommages d'une voiture déjà couverts par une retenue sur la caution (décompte validé). Responsables seulement ; aucun montant.
create or replace function public.damage_deposit_covered(p_vehicle uuid)
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select distinct f.vehicle_damage_id
  from public.vehicle_damages d
  join public.inspection_findings f on f.vehicle_damage_id = d.id
  join public.deposit_settlement_lines l on l.finding_id = f.id and l.kind = 'dommage' and l.amount > 0
  join public.deposit_settlements s on s.id = l.settlement_id and s.validated_at is not null
  where d.vehicle_id = p_vehicle
    and public.is_agency_manager(d.agency_id);
$$;

revoke all on function public.set_damage_paid(uuid, boolean, text) from public, anon;
revoke all on function public.set_damage_repaired(uuid, boolean, text) from public, anon;
revoke all on function public.damage_deposit_covered(uuid) from public, anon;
grant execute on function public.set_damage_paid(uuid, boolean, text) to authenticated;
grant execute on function public.set_damage_repaired(uuid, boolean, text) to authenticated;
grant execute on function public.damage_deposit_covered(uuid) to authenticated;
