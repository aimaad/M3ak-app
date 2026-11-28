-- M3ak — chat avec preuves et disponibilités d'une voiture.
--
--  * chat_tool_damage_history(véhicule, zone?) : pour chaque dommage, QUI en est responsable (location + client, « agence » ou « attribution incertaine »),
--    les photos AVANT (dernière inspection où le dommage était absent) et APRÈS, avec l'heure du SERVEUR, les signatures, qui a confirmé, et la retenue
--    appliquée (lignes, modifications, raisons). Le chat ne devine jamais :
--      - aucune inspection avant le dommage → il le dit (before = null) ;
--      - dommage apparu à un départ (donc entre un retour et ce départ) → « agence » ;
--      - inspection de départ sautée ou absente → « attribution incertaine ».
--    Montants : mêmes règles que les écrans. Les lignes de retenue ne sont renvoyées QUE si can_validate_settlement(agence) (propriétaire, responsable, ou employé
--    quand « Les employés peuvent valider la retenue » est activé). Jamais de prix de location, remise, barème ni prix réel.
--  * vehicle_availability_info(voiture, début, fin, accessoires?) : libre ou non, ce qui bloque (location, maintenance, indisponibilité, retour en retard, voiture
--    archivée) jusqu'à quand, accessoires manquants, et le prochain créneau libre de la MÊME durée (accessoires choisis compris). Réutilisée par le chat et par l'app.
--    La contrainte de non-chevauchement de la base reste la vérité finale : ceci ne sert qu'à informer.
--  * chat_tool_vehicle_availability(voiture, début, fin, accessoire?) : le même résultat pour les voitures qui correspondent au nom ou à la plaque.
--
-- Les deux outils du chat reçoivent l'agence de la session (p_agency, ajoutée par la fonction serveur) : un utilisateur membre de deux agences ne voit jamais les données de l'autre.
-- Règle « retour en retard » : une location en cours dont le retour prévu est dépassé bloque les périodes qui commencent dans les 24 prochaines heures.

-- ------------------------------------------------------------------ prochain créneau et disponibilité d'une voiture
create or replace function public.vehicle_availability_info(p_vehicle uuid, p_from timestamptz, p_to timestamptz, p_accessories jsonb default '[]'::jsonb, p_exclude_rental uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v public.vehicles%rowtype;
  v_blockers jsonb := '[]'::jsonb;
  v_short jsonb := '[]'::jsonb;
  v_dur interval;
  v_floor timestamptz;
  v_next timestamptz;
  v_hard boolean := false;
  v_late boolean := false;
  v_free boolean;
  r record;
  x record;
  v_avail int;
begin
  select * into v from public.vehicles where id = p_vehicle;
  -- Une voiture d'une autre agence (ou inexistante) ne donne rien.
  if not found or not public.is_agency_member(v.agency_id) then return null; end if;
  if p_from is null or p_to is null or p_to <= p_from then raise exception 'invalid_period'; end if;
  v_dur := p_to - p_from;
  if p_accessories is null or jsonb_typeof(p_accessories) <> 'array' then p_accessories := '[]'::jsonb; end if;

  if v.archived_at is not null then
    v_blockers := v_blockers || jsonb_build_array(jsonb_build_object('kind', 'archived')); v_hard := true;
  elsif v.statut::text = 'maintenance' then
    v_blockers := v_blockers || jsonb_build_array(jsonb_build_object('kind', 'maintenance')); v_hard := true;
  elsif v.statut::text = 'indisponible' then
    v_blockers := v_blockers || jsonb_build_array(jsonb_build_object('kind', 'indisponible')); v_hard := true;
  end if;

  for r in
    select rt.id, rt.numero, rt.statut::text as statut, rt.date_debut_prevue, rt.date_fin_prevue, rt.reassign_reason, c.nom_complet as customer
      from public.rentals rt left join public.customers c on c.id = rt.customer_id
     where rt.vehicle_id = v.id and rt.agency_id = v.agency_id
       and rt.statut::text in ('en_attente_confirmation', 'reservee', 'confirmee', 'en_cours')
       and rt.id is distinct from p_exclude_rental
       and tstzrange(rt.date_debut_prevue, rt.date_fin_prevue, '[)') && tstzrange(p_from, p_to, '[)')
     order by rt.date_debut_prevue
  loop
    v_blockers := v_blockers || jsonb_build_array(jsonb_build_object('kind', 'rental', 'rental_id', r.id, 'rental_number', r.numero, 'rental_status', r.statut,
      'customer', r.customer, 'from', r.date_debut_prevue, 'until', r.date_fin_prevue, 'to_reassign', r.reassign_reason is not null));
  end loop;

  -- Retour en retard : la voiture n'est pas rentrée alors que son retour prévu est passé.
  if p_from < now() + interval '24 hours' then
    for r in
      select rt.id, rt.numero, rt.date_fin_prevue, c.nom_complet as customer
        from public.rentals rt left join public.customers c on c.id = rt.customer_id
       where rt.vehicle_id = v.id and rt.agency_id = v.agency_id and rt.statut::text = 'en_cours' and rt.date_retour_reel is null
         and rt.date_fin_prevue < now() and rt.id is distinct from p_exclude_rental
         and not exists (select 1 from jsonb_array_elements(v_blockers) b where b ->> 'rental_id' = rt.id::text)
    loop
      v_late := true;
      v_blockers := v_blockers || jsonb_build_array(jsonb_build_object('kind', 'late_return', 'rental_id', r.id, 'rental_number', r.numero, 'customer', r.customer, 'expected_since', r.date_fin_prevue));
    end loop;
    if not v_late then
      v_late := exists (select 1 from jsonb_array_elements(v_blockers) b where b ->> 'kind' = 'rental' and (b ->> 'rental_status') = 'en_cours' and (b ->> 'until')::timestamptz < now());
    end if;
  end if;

  v_free := jsonb_array_length(v_blockers) = 0;

  -- Accessoires demandés : lesquels manquent sur la période.
  for x in select * from jsonb_to_recordset(p_accessories) as t(key text, quantity int) where key is not null loop
    v_avail := public.accessory_available(v.agency_id, x.key, p_from, p_to, p_exclude_rental);
    if v_avail is not null and v_avail < coalesce(x.quantity, 1) then
      v_short := v_short || jsonb_build_array(jsonb_build_object('key', x.key, 'requested', coalesce(x.quantity, 1), 'available', v_avail));
    end if;
  end loop;

  -- Prochain créneau libre de la même durée : début demandé, ou fin d'une location de la voiture / d'une location qui retient un accessoire demandé.
  if not v_hard and not (v_free and jsonb_array_length(v_short) = 0) then
    v_floor := greatest(p_from, now());
    if v_late then v_floor := greatest(v_floor, now() + interval '24 hours'); end if;
    select min(cand.c) into v_next from (
      select v_floor as c
      union
      select rt.date_fin_prevue from public.rentals rt
       where rt.vehicle_id = v.id and rt.statut::text in ('en_attente_confirmation', 'reservee', 'confirmee', 'en_cours') and rt.date_fin_prevue > v_floor and rt.id is distinct from p_exclude_rental
      union
      select rt.date_fin_prevue from public.rental_accessories a join public.rentals rt on rt.id = a.rental_id
       where rt.agency_id = v.agency_id and rt.statut::text in ('en_attente_confirmation', 'reservee', 'confirmee', 'en_cours') and rt.date_fin_prevue > v_floor
         and rt.id is distinct from p_exclude_rental and a.equipment_key in (select t.key from jsonb_to_recordset(p_accessories) as t(key text, quantity int))
    ) cand
    where not exists (
            select 1 from public.rentals r2
             where r2.vehicle_id = v.id and r2.statut::text in ('en_attente_confirmation', 'reservee', 'confirmee', 'en_cours') and r2.id is distinct from p_exclude_rental
               and tstzrange(r2.date_debut_prevue, r2.date_fin_prevue, '[)') && tstzrange(cand.c, cand.c + v_dur, '[)'))
      and not exists (
            select 1 from jsonb_to_recordset(p_accessories) as t(key text, quantity int)
             where t.key is not null and public.accessory_available(v.agency_id, t.key, cand.c, cand.c + v_dur, p_exclude_rental) < coalesce(t.quantity, 1));
  end if;

  return jsonb_build_object('vehicle_id', v.id, 'free', v_free, 'blockers', v_blockers, 'accessories_short', v_short,
    'next_slot_start', v_next, 'next_slot_end', case when v_next is null then null else v_next + v_dur end);
end;
$$;
revoke all on function public.vehicle_availability_info(uuid, timestamptz, timestamptz, jsonb, uuid) from public, anon;
grant execute on function public.vehicle_availability_info(uuid, timestamptz, timestamptz, jsonb, uuid) to authenticated;

-- ------------------------------------------------------------------ outil du chat : disponibilité
create or replace function public.chat_tool_vehicle_availability(p_vehicle text, p_from timestamptz default null, p_to timestamptz default null, p_accessory text default null, p_agency uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_key text := public.chat_clean(p_vehicle);
  v_from timestamptz := coalesce(p_from, now());
  v_to timestamptz;
  v_acc text := public.chat_clean(p_accessory);
  v_out jsonb := '[]'::jsonb;
  v record;
  e record;
  v_info jsonb;
  v_items jsonb;
  v_acc_info jsonb;
begin
  if v_key is null then return v_out; end if;
  v_to := coalesce(p_to, v_from + interval '1 day');
  if v_to <= v_from then v_to := v_from + interval '1 day'; end if;
  for v in
    select ve.id, ve.agency_id, trim(ve.marque || ' ' || ve.modele) as name, ve.immatriculation as plate
      from public.vehicles ve
     where public.is_agency_member(ve.agency_id) and (p_agency is null or ve.agency_id = p_agency)
       and (ve.immatriculation ilike '%' || v_key || '%' or (ve.marque || ' ' || ve.modele) ilike '%' || v_key || '%')
     order by ve.archived_at nulls first, ve.immatriculation limit 5
  loop
    v_items := '[]'::jsonb; v_acc_info := null;
    if v_acc is not null then
      select q.key, q.label into e from public.agency_equipment q
       where q.agency_id = v.agency_id and q.active and (q.key ilike '%' || v_acc || '%' or coalesce(q.label, '') ilike '%' || v_acc || '%') order by q.sort limit 1;
      if found then
        v_items := jsonb_build_array(jsonb_build_object('key', e.key, 'quantity', 1));
        v_acc_info := jsonb_build_object('key', e.key, 'label', e.label, 'free_units', public.accessory_available(v.agency_id, e.key, v_from, v_to), 'unlimited', public.accessory_available(v.agency_id, e.key, v_from, v_to) is null);
      else
        v_acc_info := jsonb_build_object('key', null, 'label', v_acc, 'unknown', true);
      end if;
    end if;
    v_info := public.vehicle_availability_info(v.id, v_from, v_to, v_items);
    if v_info is null then continue; end if;
    v_out := v_out || jsonb_build_array(v_info || jsonb_build_object('vehicle', v.name, 'plate', v.plate, 'period_start', v_from, 'period_end', v_to, 'accessory', v_acc_info));
  end loop;
  return v_out;
end;
$$;
revoke all on function public.chat_tool_vehicle_availability(text, timestamptz, timestamptz, text, uuid) from public, anon;
grant execute on function public.chat_tool_vehicle_availability(text, timestamptz, timestamptz, text, uuid) to authenticated;

-- ------------------------------------------------------------------ outil du chat : historique d'un dommage avec preuves
create or replace function public.chat_proof_photos(p_inspection_id uuid, p_zone text, p_limit int default 2)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  -- Les photos de faces d'une inspection les plus proches de la zone du dommage (mots communs : avant, arrière, droit, gauche).
  select coalesce(jsonb_agg(jsonb_build_object('photo_id', t.id, 'angle', t.angle, 'kind', t.kind, 'server_time', t.server_time) order by t.score desc, t.seq), '[]'::jsonb)
  from (
    select p.id, p.angle, p.kind, p.server_time, p.seq,
           (select count(*) from unnest(array['avant', 'arriere', 'droit', 'gauche']) w where p_zone like '%' || w || '%' and p.angle like '%' || w || '%') as score
      from public.inspection_v2_photos p
     where p.inspection_id = p_inspection_id and p.kind = 'face' and p.validation <> 'refusee'
     order by 6 desc, p.seq limit greatest(p_limit, 0)
  ) t;
$$;
revoke all on function public.chat_proof_photos(uuid, text, int) from public, anon, authenticated;

create or replace function public.chat_tool_damage_history(p_vehicle text, p_zone text default null, p_agency uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_key text := public.chat_clean(p_vehicle);
  v_tokens text[];
  v_out jsonb := '[]'::jsonb;
  d record;
  v_fi public.inspections%rowtype;
  v_prev public.inspections%rowtype;
  v_dep public.inspections%rowtype;
  v_ret public.inspections%rowtype;
  v_rental public.rentals%rowtype;
  v_cust text;
  v_settle public.deposit_settlements%rowtype;
  v_attr text;
  v_reason text;
  v_responsible jsonb;
  v_before jsonb;
  v_after jsonb;
  v_after_photos jsonb;
  v_lines jsonb;
  v_confirmer text;
  v_can boolean;
  v_rental_id uuid;
begin
  if v_key is null then return v_out; end if;
  -- Zone demandée en langage courant (« portière arrière droite ») : chaque mot (5 premières lettres, sans accent) doit se retrouver dans le code de la zone.
  v_tokens := coalesce((
    select array_agg(distinct left(w, 5))
      from unnest(regexp_split_to_array(translate(lower(coalesce(public.chat_clean(p_zone), '')), 'éèêëàâîïôöùûüç-_', 'eeeeaaiioouuuc  '), '\s+')) w
     where length(w) >= 3 and w not in ('les', 'des', 'sur', 'the')), '{}');

  for d in
    select vd.*, trim(ve.marque || ' ' || ve.modele) as vname, ve.immatriculation as plate
      from public.vehicle_damages vd join public.vehicles ve on ve.id = vd.vehicle_id
     where public.is_agency_member(vd.agency_id) and (p_agency is null or vd.agency_id = p_agency)
       and (ve.immatriculation ilike '%' || v_key || '%' or (ve.marque || ' ' || ve.modele) ilike '%' || v_key || '%')
       and not exists (select 1 from unnest(v_tokens) t where vd.zone not ilike '%' || t || '%')
     order by vd.created_at desc limit 12
  loop
    v_can := public.can_validate_settlement(d.agency_id);
    select * into v_fi from public.inspections where id = d.first_seen_inspection_id;
    v_prev := null; v_dep := null; v_rental := null; v_cust := null; v_settle := null; v_lines := null; v_reason := null;

    -- Dernière inspection AVANT l'apparition du dommage (donc où il était absent), non sautée et terminée.
    if v_fi.id is not null then
      select * into v_prev from public.inspections i
       where i.vehicle_id = d.vehicle_id and i.id <> v_fi.id and i.version = 2 and i.etat in ('analysee', 'signee') and coalesce(i.skipped, false) = false
         and i.date_inspection < v_fi.date_inspection
       order by i.date_inspection desc limit 1;
    end if;

    -- Attribution : jamais devinée.
    if d.attribution = 'incertaine' then
      v_attr := 'incertaine'; v_reason := 'recorded_uncertain';
    elsif v_fi.id is null then
      v_attr := 'incertaine'; v_reason := 'no_inspection';
    elsif v_fi.type::text = 'retour' and v_fi.rental_id is not null then
      select * into v_dep from public.inspections i where i.rental_id = v_fi.rental_id and i.type::text = 'depart' order by i.date_inspection desc limit 1;
      if v_dep.id is null or coalesce(v_dep.skipped, false) or v_dep.etat not in ('analysee', 'signee') then
        v_attr := 'incertaine'; v_reason := 'departure_skipped';
      else
        v_attr := 'location';
      end if;
    else
      -- Constaté à un départ (ou à une inspection de référence) : le dommage est apparu avant la location, donc imputé à l'agence.
      v_attr := 'agence';
    end if;

    v_rental_id := coalesce(d.attributed_rental_id, case when v_fi.type::text = 'retour' then v_fi.rental_id end);
    if v_rental_id is not null then
      select * into v_rental from public.rentals where id = v_rental_id and agency_id = d.agency_id;
      select c.nom_complet into v_cust from public.customers c where c.id = v_rental.customer_id and c.agency_id = d.agency_id;
      select * into v_settle from public.deposit_settlements s where s.rental_id = v_rental_id and s.agency_id = d.agency_id;
    end if;

    v_responsible := case v_attr
      when 'location' then jsonb_build_object('type', 'customer', 'rental_id', v_rental.id, 'rental_number', v_rental.numero, 'customer', v_cust,
        'rental_start', v_rental.date_debut_prevue, 'rental_end', v_rental.date_fin_prevue)
      when 'agence' then jsonb_build_object('type', 'agency')
      else jsonb_build_object('type', 'unknown', 'reason', v_reason, 'candidate_rental_id', v_rental.id, 'candidate_rental_number', v_rental.numero) end;

    v_before := case when v_prev.id is null then null else jsonb_build_object(
      'inspection_id', v_prev.id, 'type', v_prev.type, 'at', coalesce(v_prev.finished_at, v_prev.date_inspection),
      'signed', v_prev.signature_path is not null, 'signed_at', v_prev.signed_at, 'has_position', v_prev.latitude is not null,
      'photos', public.chat_proof_photos(v_prev.id, d.zone, 2)) end;

    select jsonb_agg(distinct jsonb_build_object('photo_id', p.id, 'angle', p.angle, 'kind', p.kind, 'server_time', p.server_time)) into v_after_photos
      from public.inspection_v2_photos p
     where p.agency_id = d.agency_id and p.id in (
       select d.after_photo_id
       union select f.photo_id from public.inspection_findings f where f.vehicle_damage_id = d.id and f.inspection_id = v_fi.id
       union select f.closeup_photo_id from public.inspection_findings f where f.vehicle_damage_id = d.id and f.inspection_id = v_fi.id);
    v_after := case when v_fi.id is null then null else jsonb_build_object(
      'inspection_id', v_fi.id, 'type', v_fi.type, 'at', coalesce(v_fi.finished_at, v_fi.date_inspection),
      'signed', v_fi.signature_path is not null, 'signed_at', v_fi.signed_at, 'has_position', v_fi.latitude is not null,
      'photos', coalesce(v_after_photos, '[]'::jsonb)) end;

    select coalesce(nullif(m.nom_complet, ''), btrim(coalesce(m.prenom, '') || ' ' || coalesce(m.nom, ''))) into v_confirmer
      from public.agency_members m where m.agency_id = d.agency_id and m.user_id = d.confirmed_by limit 1;

    -- Retenue : lignes liées à ce dommage, uniquement pour qui peut voir/valider la retenue (même règle que les écrans). Jamais la base de calcul ni le barème.
    if v_can and v_settle.id is not null then
      select coalesce(jsonb_agg(jsonb_build_object('label', l.label, 'amount', l.amount, 'adjusted_from', l.adjusted_from, 'adjust_reason', l.adjust_reason,
               'adjusted_at', l.adjusted_at, 'enabled', l.enabled, 'removed', coalesce(l.removed, false), 'removed_reason', l.removed_reason_code,
               'uncertain', l.uncertain) order by l.created_at), '[]'::jsonb) into v_lines
        from public.deposit_settlement_lines l
       where l.settlement_id = v_settle.id and l.agency_id = d.agency_id
         and l.finding_id in (select f.id from public.inspection_findings f where f.vehicle_damage_id = d.id);
    end if;

    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'damage_id', d.id, 'vehicle_id', d.vehicle_id, 'vehicle', d.vname, 'plate', d.plate, 'zone', d.zone, 'damage_type', d.type, 'severity', d.gravite,
      'repair_status', d.statut, 'found_by', d.source, 'attribution', v_attr, 'responsible', v_responsible,
      'before', v_before, 'before_missing', v_prev.id is null, 'after', v_after,
      'confirmed_by', nullif(v_confirmer, ''), 'confirmed_at', d.confirmed_at,
      'settlement', case when v_settle.id is null then null else jsonb_build_object('id', v_settle.id, 'rental_id', v_settle.rental_id, 'client_signed_at', v_settle.client_signed_at,
        'validated_at', v_settle.validated_at, 'report_sealed', v_settle.report_sealed_at is not null) end,
      'retenue_visible', v_can, 'retenue', v_lines));
  end loop;
  return v_out;
end;
$$;
revoke all on function public.chat_tool_damage_history(text, text, uuid) from public, anon;
grant execute on function public.chat_tool_damage_history(text, text, uuid) to authenticated;

-- ------------------------------------------------------------------ cartes du chat : la carte « preuve » (photos, faits, retenue) est plus grosse qu'une carte de voitures
alter table public.chat_convo_messages drop constraint if exists chat_convo_messages_cards_check;
do $$ declare c text; begin
  for c in select conname from pg_constraint where conrelid = 'public.chat_convo_messages'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%pg_column_size(cards)%' loop
    execute format('alter table public.chat_convo_messages drop constraint %I', c);
  end loop;
end $$;
alter table public.chat_convo_messages add constraint chat_convo_messages_cards_check check (jsonb_typeof(cards) = 'array' and pg_column_size(cards) <= 24000);
