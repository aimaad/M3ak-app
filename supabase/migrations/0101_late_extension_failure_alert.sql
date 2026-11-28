-- M3ak — si la prolongation d'un retour en retard ne peut pas être enregistrée à la clôture, le propriétaire est alerté
-- (« Prolongation non enregistrée pour RES-… : à faire à la main »). La clôture, elle, passe toujours.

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
    -- Le propriétaire est prévenu : la prolongation est à faire à la main depuis le dossier (l'alerte ouvre la prolongation).
    begin
      perform public.notify_agency(NEW.agency_id, 'late_extension_failed', 'rental', 'urgent',
        jsonb_build_object('rental', NEW.numero, 'vehicle', (select trim(coalesce(marque, '') || ' ' || coalesce(modele, '')) from public.vehicles where id = NEW.vehicle_id),
                           'plate', (select immatriculation from public.vehicles where id = NEW.vehicle_id)),
        array[NEW.branch_retour_id], 'managers', 'rental', NEW.id, 'late_extension_failed:' || NEW.id::text);
    exception when others then
      raise warning 'apply_late_extension (alerte): %', sqlerrm;
    end;
  end;
  return null;
end;
$$;

