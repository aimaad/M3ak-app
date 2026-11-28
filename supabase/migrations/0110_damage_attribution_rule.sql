-- M3ak — règle d'attribution des dommages, définie à un seul endroit (damage_attribution) et utilisée à l'enregistrement ET par le chat.
--
-- Pour un dommage vu pour la première fois à l'inspection I :
--   * I est un RETOUR de la location N : client de N (« location ») si l'inspection de DÉPART de N existe, n'a pas été sautée et est terminée ;
--     sinon « incertaine » (on ne sait pas si le dommage était déjà là au départ) ;
--   * I est un DÉPART de la location N : le dommage est apparu entre le retour de la location précédente (N-1) et ce départ.
--       - N-1 a un retour inspecté (non sauté, terminé)        → « agence » ;
--       - N-1 existe mais son retour n'a pas été inspecté      → « incertaine » (client de N-1 ou agence ; N-1 est indiquée comme candidate) ;
--       - aucune location avant                                → « agence » (la voiture était déjà comme ça à son arrivée) ;
--   * inspection de référence (sans location)                  → « agence ».
-- « incertaine » ne désigne JAMAIS un client.

create or replace function public.damage_attribution(p_inspection_id uuid)
returns table (attribution text, reason text, rental_id uuid)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_i public.inspections%rowtype;
  v_dep public.inspections%rowtype;
  v_prev public.rentals%rowtype;
begin
  select * into v_i from public.inspections where id = p_inspection_id;
  if not found then return query select 'incertaine'::text, 'no_inspection'::text, null::uuid; return; end if;

  if v_i.type::text = 'retour' and v_i.rental_id is not null then
    select * into v_dep from public.inspections d where d.rental_id = v_i.rental_id and d.type::text = 'depart' order by d.date_inspection desc limit 1;
    if not found or coalesce(v_dep.skipped, false) or v_dep.etat is distinct from 'analysee' and v_dep.etat is distinct from 'signee' then
      return query select 'incertaine'::text, 'departure_skipped'::text, v_i.rental_id;
    else
      return query select 'location'::text, null::text, v_i.rental_id;
    end if;
    return;
  end if;

  if v_i.type::text = 'depart' and v_i.rental_id is not null then
    -- Location précédente de la même voiture : la dernière terminée avant ce départ.
    select * into v_prev from public.rentals r
     where r.vehicle_id = v_i.vehicle_id and r.agency_id = v_i.agency_id and r.id <> v_i.rental_id and r.statut::text = 'terminee'
       and coalesce(r.date_retour_reel, r.date_fin_prevue) <= v_i.date_inspection
     order by coalesce(r.date_retour_reel, r.date_fin_prevue) desc limit 1;
    if not found then
      return query select 'agence'::text, 'no_previous_rental'::text, null::uuid;
      return;
    end if;
    if exists (
      select 1 from public.inspections x
       where x.rental_id = v_prev.id and x.type::text = 'retour' and coalesce(x.skipped, false) = false and x.statut::text = 'terminee'
         and (x.version = 1 or x.etat in ('analysee', 'signee'))
    ) then
      return query select 'agence'::text, 'between_rentals'::text, null::uuid;
    else
      return query select 'incertaine'::text, 'previous_return_not_inspected'::text, v_prev.id;
    end if;
    return;
  end if;

  return query select 'agence'::text, 'reference'::text, null::uuid;
end;
$$;
revoke all on function public.damage_attribution(uuid) from public, anon, authenticated;

-- Enregistrement des dommages à la validation de l'inspection : même règle.
CREATE OR REPLACE FUNCTION public.validate_inspection_state(p_inspection_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_insp public.inspections%rowtype;
  v_f public.inspection_findings%rowtype;
  v_damage uuid;
  v_created int := 0;
begin
  select * into v_insp from public.inspections where id = p_inspection_id;
  if not found or v_insp.version <> 2 then raise exception 'inspection_not_found'; end if;
  if not public.is_agency_member(v_insp.agency_id) then raise exception 'forbidden'; end if;
  if v_insp.etat = 'signee' then raise exception 'inspection_signed_immutable'; end if;
  if exists (select 1 from public.inspection_findings where inspection_id = p_inspection_id and decision = 'propose') then
    raise exception 'findings_pending';
  end if;
  if exists (select 1 from public.inspection_findings where inspection_id = p_inspection_id and decision = 'confirme'
             and vehicle_damage_id is null and matches_damage_id is null and closeup_photo_id is null) then
    raise exception 'closeup_required';
  end if;

  for v_f in select * from public.inspection_findings where inspection_id = p_inspection_id and decision = 'confirme' and vehicle_damage_id is null loop
    if v_f.matches_damage_id is not null then
      v_damage := v_f.matches_damage_id;
    else
      insert into public.vehicle_damages (
        agency_id, vehicle_id, zone, type, gravite, source, first_seen_inspection_id, attribution, attributed_rental_id,
        before_inspection_id, after_inspection_id, after_photo_id, confirmed_by, confirmed_at
      ) values (
        v_insp.agency_id, v_insp.vehicle_id, v_f.zone, v_f.type, v_f.gravite, case when v_f.manual then 'manuel' else 'inspection' end, p_inspection_id,
        (public.damage_attribution(v_insp.id)).attribution,
        (public.damage_attribution(v_insp.id)).rental_id,
        null, p_inspection_id, coalesce(v_f.closeup_photo_id, v_f.photo_id), v_f.decided_by, v_f.decided_at
      ) returning id into v_damage;
      v_created := v_created + 1;
    end if;
    update public.inspection_findings set vehicle_damage_id = v_damage where id = v_f.id;
  end loop;

  if v_insp.etat is distinct from 'analysee' then
    update public.inspections set etat = 'analysee', statut = 'terminee', finished_at = coalesce(finished_at, now()) where id = p_inspection_id;
  end if;
  perform public.audit_inspection(p_inspection_id, 'state_validated', jsonb_build_object('new_damages', v_created));
  -- Constat de RETOUR fait par un employé : le propriétaire est prévenu pour valider la retenue sur la caution.
  if v_insp.type::text = 'retour' and v_insp.rental_id is not null and not public.can_validate_settlement(v_insp.agency_id) then
    perform public.notify_agency(v_insp.agency_id, 'settlement_pending', 'rental', 'warning', public.notification_rental_context(v_insp.rental_id),
      null, 'managers', 'rental', v_insp.rental_id, 'settlement_pending:' || v_insp.rental_id::text);
  end if;
  return v_created;
end;
$function$;

-- Outil du chat : même règle (les dommages repris d'anciennes inspections gardent leur attribution enregistrée).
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
    v_prev := null; v_rental := null; v_cust := null; v_settle := null; v_lines := null; v_reason := null;

    -- Dernière inspection AVANT l'apparition du dommage (donc où il était absent), non sautée et terminée.
    if v_fi.id is not null then
      select * into v_prev from public.inspections i
       where i.vehicle_id = d.vehicle_id and i.id <> v_fi.id and i.version = 2 and i.etat in ('analysee', 'signee') and coalesce(i.skipped, false) = false
         and i.date_inspection < v_fi.date_inspection
       order by i.date_inspection desc limit 1;
    end if;

    -- Attribution : jamais devinée. Même règle que celle enregistrée à la validation de l'inspection (fonction damage_attribution).
    if d.source = 'ancienne_inspection' then
      v_attr := d.attribution; v_reason := 'legacy'; v_rental_id := d.attributed_rental_id;
    elsif v_fi.id is null then
      v_attr := 'incertaine'; v_reason := 'no_inspection'; v_rental_id := d.attributed_rental_id;
    else
      select x.attribution, x.reason, x.rental_id into v_attr, v_reason, v_rental_id from public.damage_attribution(v_fi.id) x;
    end if;

    if v_rental_id is not null then
      select * into v_rental from public.rentals where id = v_rental_id and agency_id = d.agency_id;
      select c.nom_complet into v_cust from public.customers c where c.id = v_rental.customer_id and c.agency_id = d.agency_id;
      select * into v_settle from public.deposit_settlements s where s.rental_id = v_rental_id and s.agency_id = d.agency_id;
    end if;

    v_responsible := case v_attr
      when 'location' then jsonb_build_object('type', 'customer', 'rental_id', v_rental.id, 'rental_number', v_rental.numero, 'customer', v_cust,
        'rental_start', v_rental.date_debut_prevue, 'rental_end', v_rental.date_fin_prevue)
      when 'agence' then jsonb_build_object('type', 'agency', 'reason', v_reason)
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

-- Dommages déjà enregistrés : remise à la règle (seulement ceux vus à une inspection de la nouvelle génération).
update public.vehicle_damages d
   set attribution = (select x.attribution from public.damage_attribution(d.first_seen_inspection_id) x),
       attributed_rental_id = (select x.rental_id from public.damage_attribution(d.first_seen_inspection_id) x)
 where d.source <> 'ancienne_inspection' and d.first_seen_inspection_id is not null
   and (d.attribution, d.attributed_rental_id) is distinct from (
     (select x.attribution from public.damage_attribution(d.first_seen_inspection_id) x),
     (select x.rental_id from public.damage_attribution(d.first_seen_inspection_id) x));
