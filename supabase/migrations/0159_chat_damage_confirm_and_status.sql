-- Chat : confirmation du dommage visé + état « payé / réparé ».
--  * p_damage : un seul dommage précis (celui que l'employé a confirmé) ; p_exclude : dommages déjà refusés (« non, un autre ») ;
--  * le résultat indique maintenant si le dommage est payé par le locataire et s'il est réparé (champs de la migration 0157).
-- L'ancienne version (3 arguments) est retirée : deux versions côte à côte rendraient l'appel ambigu.
drop function if exists public.chat_tool_damage_history(text, text, uuid);

create function public.chat_tool_damage_history(p_vehicle text default null, p_zone text default null, p_agency uuid default null, p_damage uuid default null, p_exclude uuid[] default null)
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
  if v_key is null and p_damage is null then return v_out; end if;
  -- Zone demandée en langage courant (« portière arrière droite ») : chaque mot (5 premières lettres, sans accent) doit se retrouver dans le code de la zone.
  v_tokens := coalesce((
    select array_agg(distinct left(w, 5))
      from unnest(regexp_split_to_array(translate(lower(coalesce(public.chat_clean(p_zone), '')), 'éèêëàâîïôöùûüç-_', 'eeeeaaiioouuuc  '), '\s+')) w
     where length(w) >= 3 and w not in ('les', 'des', 'sur', 'the')), '{}');

  for d in
    select vd.*, trim(ve.marque || ' ' || ve.modele) as vname, ve.immatriculation as plate
      from public.vehicle_damages vd join public.vehicles ve on ve.id = vd.vehicle_id
     where public.is_agency_member(vd.agency_id) and (p_agency is null or vd.agency_id = p_agency)
       and (p_damage is not null or ve.immatriculation ilike '%' || v_key || '%' or (ve.marque || ' ' || ve.modele) ilike '%' || v_key || '%')
       and (p_damage is null or vd.id = p_damage)
       and (p_exclude is null or vd.id <> all(p_exclude))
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
      'repair_status', d.statut, 'paid_by_renter', d.paid_by_renter, 'paid_at', d.paid_at, 'paid_note', d.paid_note, 'repaired_at', d.repaired_at, 'repair_note', d.repair_note, 'found_by', d.source, 'attribution', v_attr, 'responsible', v_responsible,
      'before', v_before, 'before_missing', v_prev.id is null, 'after', v_after,
      'confirmed_by', nullif(v_confirmer, ''), 'confirmed_at', d.confirmed_at,
      'settlement', case when v_settle.id is null then null else jsonb_build_object('id', v_settle.id, 'rental_id', v_settle.rental_id, 'client_signed_at', v_settle.client_signed_at,
        'validated_at', v_settle.validated_at, 'report_sealed', v_settle.report_sealed_at is not null) end,
      'retenue_visible', v_can, 'retenue', v_lines));
  end loop;
  return v_out;
end;
$$;

revoke all on function public.chat_tool_damage_history(text, text, uuid, uuid, uuid[]) from public, anon;
grant execute on function public.chat_tool_damage_history(text, text, uuid, uuid, uuid[]) to authenticated;
