-- M3ak — clôture d'un retour en retard qui n'échoue jamais, voiture suivante « à réaffecter », réservation + accessoires en une seule opération.
--
-- 1. Retour en retard (règle « le client doit prolonger ») :
--    * la prolongation est enregistrée APRÈS la clôture (déclencheur AFTER) sur une location déjà « terminée » : la règle de non-chevauchement
--      (migration 0056, qui ne contrôle que les locations actives) ne s'applique donc pas à elle, et la clôture n'est jamais refusée ;
--    * tout le traitement est protégé : en cas d'erreur inattendue, la clôture passe quand même (un avertissement est journalisé) ;
--    * la réservation suivante sur la même voiture est marquée « Voiture en retard : à réaffecter » (colonnes reassign_*) ; la marque disparaît
--      quand on change la voiture ou le statut de cette réservation ;
--    * le propriétaire est alerté avec les voitures libres sur ce créneau.
-- 2. `create_rental_with_accessories` : réservation, caution et accessoires dans UNE transaction ; si le stock manque, rien n'est créé.

alter table public.rentals
  add column if not exists reassign_reason text check (reassign_reason in ('late_return')),
  add column if not exists reassign_since timestamptz;

create or replace function public.clear_rental_reassign()
returns trigger
language plpgsql
as $$
begin
  if NEW.vehicle_id is distinct from OLD.vehicle_id or NEW.statut is distinct from OLD.statut then
    NEW.reassign_reason := null;
    NEW.reassign_since := null;
  end if;
  return NEW;
end;
$$;
drop trigger if exists trg_clear_rental_reassign on public.rentals;
create trigger trg_clear_rental_reassign before update of vehicle_id, statut on public.rentals for each row execute function public.clear_rental_reassign();

-- Voitures libres sur un créneau (même agence, non archivées, pas en maintenance, aucune location active qui chevauche).
create or replace function public.free_vehicles_for(p_agency_id uuid, p_start timestamptz, p_end timestamptz, p_exclude_vehicle uuid default null)
returns table (id uuid, marque text, modele text, immatriculation text)
language sql
stable
security definer
set search_path = public
as $$
  select v.id, v.marque, v.modele, v.immatriculation
    from public.vehicles v
   where v.agency_id = p_agency_id and v.archived_at is null and v.statut::text <> 'maintenance'
     and v.id is distinct from p_exclude_vehicle
     and public.is_agency_member(p_agency_id)
     and not exists (
       select 1 from public.rentals r
        where r.vehicle_id = v.id and r.statut::text in ('en_attente_confirmation', 'reservee', 'confirmee', 'en_cours')
          and tstzrange(r.date_debut_prevue, r.date_fin_prevue, '[)') && tstzrange(p_start, p_end, '[)'))
   order by v.marque, v.modele, v.immatriculation;
$$;
revoke all on function public.free_vehicles_for(uuid, timestamptz, timestamptz, uuid) from public, anon;
grant execute on function public.free_vehicles_for(uuid, timestamptz, timestamptz, uuid) to authenticated;

create or replace function public.apply_late_extension()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  q record;
  v_ext uuid;
  v_total numeric;
  v_next record;
  v_vehicle text;
  v_plate text;
  v_cars text;
begin
  if exists (select 1 from public.rental_extensions where rental_id = NEW.id and kind = 'retard') then return null; end if;
  begin
    select * into q from public.late_extension_quote(NEW.id);
    if q.minutes is null then return null; end if;
    perform set_config('m3ak.system', '1', true);
    update public.rentals set date_fin_prevue = q.new_end where id = NEW.id;
    select prix_total into v_total from public.rentals where id = NEW.id;
    if q.prorata and v_total > q.price_after then
      update public.rentals set remise_montant = coalesce(remise_montant, 0) + (v_total - q.price_after),
             remise_libelle = coalesce(nullif(btrim(remise_libelle), ''), 'Prolongation au prorata') where id = NEW.id;
    end if;
    insert into public.rental_extensions (agency_id, rental_id, previous_end, new_end, minutes_late, price_before, price_after, amount, daily, days_label, prorata)
    values (NEW.agency_id, NEW.id, OLD.date_fin_prevue, q.new_end, q.minutes, q.price_before, q.price_after, q.amount, q.daily,
            (case when q.prorata then round(q.minutes / 1440.0, 2)::text else ceil(q.minutes / 1440.0)::text end), q.prorata)
    returning id into v_ext;
    update public.deposit_settlement_lines l set extension_id = v_ext
      from public.deposit_settlements s where s.id = l.settlement_id and s.rental_id = NEW.id and l.kind = 'prolongation' and l.extension_id is null;
    perform set_config('m3ak.system', '', true);

    select trim(coalesce(marque, '') || ' ' || coalesce(modele, '')), immatriculation into v_vehicle, v_plate from public.vehicles where id = NEW.vehicle_id;
    for v_next in
      select r2.id, r2.numero, r2.date_debut_prevue, r2.date_fin_prevue, r2.branch_depart_id from public.rentals r2
       where r2.vehicle_id = NEW.vehicle_id and r2.id <> NEW.id and r2.statut::text in ('reservee', 'confirmee', 'en_attente_confirmation')
         and r2.date_debut_prevue < q.new_end and r2.date_debut_prevue >= OLD.date_fin_prevue - interval '1 minute'
    loop
      update public.rentals set reassign_reason = 'late_return', reassign_since = now() where id = v_next.id;
      select string_agg(x.name, ', ') into v_cars from (
        select trim(coalesce(f.marque, '') || ' ' || coalesce(f.modele, '')) || ' (' || f.immatriculation || ')' as name
          from public.free_vehicles_for_system(NEW.agency_id, v_next.date_debut_prevue, v_next.date_fin_prevue, NEW.vehicle_id) f limit 4) x;
      perform public.notify_agency(NEW.agency_id, 'late_return_conflict', 'rental', 'urgent',
        jsonb_build_object('vehicle', v_vehicle, 'plate', v_plate, 'rental', v_next.numero,
                           'time', to_char(v_next.date_debut_prevue at time zone 'Africa/Casablanca', 'HH24:MI'), 'cars', coalesce(v_cars, '')),
        array[v_next.branch_depart_id], 'managers', 'rental', v_next.id, 'late_return_conflict:' || v_next.id::text);
    end loop;
  exception when others then
    -- Jamais de blocage de la clôture : on la laisse passer et on garde la trace de l'incident.
    perform set_config('m3ak.system', '', true);
    raise warning 'apply_late_extension: %', sqlerrm;
  end;
  return null;
end;
$$;

-- Même liste que free_vehicles_for, sans contrôle d'utilisateur (tâches du système : déclencheurs).
create or replace function public.free_vehicles_for_system(p_agency_id uuid, p_start timestamptz, p_end timestamptz, p_exclude_vehicle uuid default null)
returns table (id uuid, marque text, modele text, immatriculation text)
language sql
stable
security definer
set search_path = public
as $$
  select v.id, v.marque, v.modele, v.immatriculation
    from public.vehicles v
   where v.agency_id = p_agency_id and v.archived_at is null and v.statut::text <> 'maintenance'
     and v.id is distinct from p_exclude_vehicle
     and not exists (
       select 1 from public.rentals r
        where r.vehicle_id = v.id and r.statut::text in ('en_attente_confirmation', 'reservee', 'confirmee', 'en_cours')
          and tstzrange(r.date_debut_prevue, r.date_fin_prevue, '[)') && tstzrange(p_start, p_end, '[)'))
   order by v.marque, v.modele, v.immatriculation;
$$;
revoke all on function public.free_vehicles_for_system(uuid, timestamptz, timestamptz, uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------ réservation + caution + accessoires : tout ou rien
-- Le message d'erreur de stock contient la clé de l'accessoire épuisé (« accessory_out_of_stock:siege_bebe ») pour que l'écran puisse le nommer.
create or replace function public.rental_accessory_fill()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rental public.rentals%rowtype;
  v_item public.agency_equipment%rowtype;
  v_avail int;
begin
  select * into v_rental from public.rentals where id = NEW.rental_id;
  if not found then raise exception 'rental_not_found'; end if;
  if v_rental.statut::text not in ('en_attente_confirmation', 'confirmee', 'reservee') then raise exception 'accessory_locked'; end if;
  select * into v_item from public.agency_equipment where agency_id = v_rental.agency_id and key = NEW.equipment_key;
  if not found or not v_item.rentable or not v_item.active then raise exception 'accessory_not_rentable:%', NEW.equipment_key; end if;
  v_avail := public.accessory_available(v_rental.agency_id, NEW.equipment_key, v_rental.date_debut_prevue, v_rental.date_fin_prevue, NEW.rental_id);
  if v_avail is not null and NEW.quantity > v_avail then raise exception 'accessory_out_of_stock:%', NEW.equipment_key; end if;
  NEW.agency_id := v_rental.agency_id;
  NEW.unit_price := v_item.daily_price;
  NEW.days := coalesce(v_rental.duree_jours, (select duree from public.rental_base_price(v_rental.vehicle_id, v_rental.date_debut_prevue, v_rental.date_fin_prevue)));
  NEW.line_total := round(NEW.quantity * NEW.unit_price * NEW.days, 2);
  NEW.created_by := coalesce(auth.uid(), NEW.created_by);
  return NEW;
end;
$$;

-- SECURITY INVOKER : la création de la location et de la caution suit les droits de l'utilisateur (RLS, règles employé) ;
-- l'ajout des accessoires passe par set_rental_accessories (qui calcule le prix et contrôle le stock). Une seule transaction : une erreur annule tout.
create or replace function public.create_rental_with_accessories(p_agency_id uuid, p_rental jsonb, p_items jsonb)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  r public.rentals%rowtype;
  v_id uuid;
begin
  r := jsonb_populate_record(null::public.rentals, p_rental);
  insert into public.rentals (agency_id, vehicle_id, customer_id, driver_id, branch_depart_id, branch_retour_id, lieu_depart, lieu_retour, statut,
                              date_debut_prevue, date_fin_prevue, frais_supplementaires, remise_montant, remise_libelle, frais_libelle,
                              acompte_prevu, caution_montant, caution_mode, notes, created_by)
  values (p_agency_id, r.vehicle_id, r.customer_id, r.driver_id, r.branch_depart_id, r.branch_retour_id, r.lieu_depart, r.lieu_retour, r.statut,
          r.date_debut_prevue, r.date_fin_prevue, coalesce(r.frais_supplementaires, 0), coalesce(r.remise_montant, 0), r.remise_libelle, r.frais_libelle,
          coalesce(r.acompte_prevu, 0), coalesce(r.caution_montant, 0), coalesce(r.caution_mode, 'carte'), r.notes, auth.uid())
  returning id into v_id;
  insert into public.deposits (agency_id, rental_id, montant_bloque) values (p_agency_id, v_id, coalesce(r.caution_montant, 0));
  if p_items is not null and jsonb_array_length(p_items) > 0 then
    perform public.set_rental_accessories(v_id, p_items);
  end if;
  return v_id;
end;
$$;
revoke all on function public.create_rental_with_accessories(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.create_rental_with_accessories(uuid, jsonb, jsonb) to authenticated;
