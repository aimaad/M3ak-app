-- M3ak — prolonger alors que la voiture est réservée après : bloqué par défaut (il faut faire le retour) ; sinon la prolongation peut
-- annuler explicitement les réservations qui gênent (jamais une location déjà partie). L'annulation est notée dans le journal.

create or replace function public.extension_preview(p_rental_id uuid, p_new_end timestamptz, p_for_client boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_r public.rentals%rowtype;
  v_base record;
  v_conflict record;
  v_conflicts jsonb;
  v_late record;
  v_perday numeric;
  v_acc_new numeric;
  v_new_total numeric;
  v_see boolean;
begin
  if auth.uid() is null or not public.can_access_rental(p_rental_id) then raise exception 'rental_not_found'; end if;
  select * into v_r from public.rentals where id = p_rental_id;
  if v_r.statut::text in ('terminee', 'annulee') then raise exception 'rental_not_extendable'; end if;
  if p_new_end is null or p_new_end <= v_r.date_fin_prevue then raise exception 'extension_not_after_end'; end if;
  select * into v_late from public.late_extension_pricing(p_rental_id, p_new_end);
  -- Location en retard : on ne peut pas choisir une date déjà passée.
  if v_late.is_late and p_new_end <= now() then raise exception 'extension_not_after_now'; end if;
  v_see := p_for_client or public.can_see_amounts(v_r.agency_id);

  select r.id, c.nom_complet as client, r.date_debut_prevue as debut into v_conflict
    from public.rentals r left join public.customers c on c.id = r.customer_id
   where r.vehicle_id = v_r.vehicle_id and r.id <> p_rental_id and r.statut::text in ('reservee', 'confirmee', 'en_cours')
     and tstzrange(r.date_debut_prevue, r.date_fin_prevue, '[)') && tstzrange(v_r.date_fin_prevue, p_new_end, '[)')
   order by r.date_debut_prevue limit 1;

  -- Toutes les réservations qui gênent (pas seulement la première) : le propriétaire ou l'employé peut décider de les annuler.
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'numero', x.numero, 'client', c.nom_complet, 'start', x.date_debut_prevue, 'end', x.date_fin_prevue,
           'started', x.statut::text = 'en_cours', 'has_payment', coalesce(x.acompte_paye, 0) > 0) order by x.date_debut_prevue), '[]'::jsonb) into v_conflicts
    from public.rentals x left join public.customers c on c.id = x.customer_id
   where x.vehicle_id = v_r.vehicle_id and x.id <> p_rental_id and x.statut::text in ('reservee', 'confirmee', 'en_cours', 'en_attente_confirmation')
     and tstzrange(x.date_debut_prevue, x.date_fin_prevue, '[)') && tstzrange(v_r.date_fin_prevue, p_new_end, '[)');
  select * into v_base from public.rental_base_price(v_r.vehicle_id, v_r.date_debut_prevue, p_new_end);
  select coalesce(sum(quantity * unit_price), 0) into v_perday from public.rental_accessories where rental_id = p_rental_id;
  v_acc_new := round(v_perday * v_base.duree, 2);
  v_new_total := greatest(0, round(v_base.sous_total + coalesce(v_r.frais_supplementaires, 0) + v_acc_new - coalesce(v_r.remise_montant, 0), 2));

  return jsonb_build_object(
    'old_end', v_r.date_fin_prevue, 'new_end', p_new_end,
    'extra_days', v_base.duree - coalesce(v_r.duree_jours, v_base.duree),
    'free', v_conflict.id is null,
    'conflict_from', v_conflict.debut, 'conflict_client', v_conflict.client, 'conflicts', v_conflicts,
    'amounts_visible', v_see,
    'per_day', case when v_see then round(v_base.sous_total / greatest(v_base.duree, 1), 2) end,
    'days_price', case when v_see then
        case when v_late.is_late then v_late.future_days_price else round(v_base.sous_total - coalesce(v_r.sous_total, 0), 2) end end,
    'options_price', case when v_see then
        case when v_late.is_late then v_late.future_options else round(v_acc_new - coalesce(v_r.accessoires_total, 0), 2) end end,
    'options_per_day', case when v_see then v_perday end,
    'extra_total', case when v_see then
        case when v_late.is_late then v_late.desired_extra else round(v_new_total - coalesce(v_r.prix_total, 0), 2) end end,
    -- Retard : durée, règle de l'agence et jours prolongés À PARTIR D'AUJOURD'HUI ; le montant du retard n'est montré qu'à qui voit les montants.
    'late', case when v_late.is_late then jsonb_build_object(
        'minutes', v_late.minutes, 'days_started', v_late.days_started, 'mode', v_late.mode, 'tolerance', v_late.tolerance,
        'future_days', v_late.future_days, 'fee', case when v_see then v_late.fee end) end);
end;
$$;
revoke all on function public.extension_preview(uuid, timestamptz, boolean) from public, anon;
grant execute on function public.extension_preview(uuid, timestamptz, boolean) to authenticated;


drop function if exists public.extend_rental(uuid, timestamptz, text, text, text);
create or replace function public.extend_rental(p_rental_id uuid, p_new_end timestamptz, p_mode text, p_pay_when text, p_signature_path text default null, p_cancel_conflicts boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r public.rentals%rowtype;
  v_numero int;
  v_after public.rentals%rowtype;
  v_late record;
  v_delta numeric;
  v_id uuid := gen_random_uuid();
  v_x record;
  v_cancelled int := 0;
begin
  if auth.uid() is null or not public.can_access_rental(p_rental_id) then raise exception 'rental_not_found'; end if;
  select * into v_r from public.rentals where id = p_rental_id for update;
  if v_r.statut::text not in ('en_attente_confirmation', 'reservee', 'confirmee', 'en_cours') then raise exception 'rental_not_extendable'; end if;
  if p_new_end is null or p_new_end <= v_r.date_fin_prevue then raise exception 'extension_not_after_end'; end if;
  if p_new_end > v_r.date_fin_prevue + interval '90 days' then raise exception 'extension_too_long'; end if;
  if p_mode not in ('present', 'distance') then raise exception 'extension_mode_invalid'; end if;
  if p_pay_when not in ('maintenant', 'au_retour') then raise exception 'extension_pay_invalid'; end if;
  if p_mode = 'present' and nullif(btrim(coalesce(p_signature_path, '')), '') is null then raise exception 'extension_signature_required'; end if;
  if p_signature_path is not null and p_signature_path not like v_r.agency_id::text || '/%' then raise exception 'storage_path_invalid'; end if;
  -- Calculé AVANT de changer la date : le retard se mesure depuis l'ancienne date de fin.
  select * into v_late from public.late_extension_pricing(p_rental_id, p_new_end);
  if v_late.is_late and p_new_end <= now() then raise exception 'extension_not_after_now'; end if;

  -- Une autre réservation gêne : elle n'est annulée que si on l'a demandé explicitement, et jamais si le client est déjà parti avec la voiture.
  if p_cancel_conflicts then
    if exists (select 1 from public.rentals x where x.vehicle_id = v_r.vehicle_id and x.id <> p_rental_id and x.statut::text = 'en_cours'
                  and tstzrange(x.date_debut_prevue, x.date_fin_prevue, '[)') && tstzrange(v_r.date_fin_prevue, p_new_end, '[)')) then
      raise exception 'extend_conflict_started';
    end if;
    perform set_config('m3ak.system', '1', true);
    for v_x in
      select x.id, x.numero from public.rentals x
       where x.vehicle_id = v_r.vehicle_id and x.id <> p_rental_id and x.statut::text in ('reservee', 'confirmee', 'en_attente_confirmation')
         and tstzrange(x.date_debut_prevue, x.date_fin_prevue, '[)') && tstzrange(v_r.date_fin_prevue, p_new_end, '[)')
    loop
      update public.rentals set statut = 'annulee' where id = v_x.id;
      perform public.audit_event(v_r.agency_id, 'rental_cancelled_for_extension', coalesce(nullif(v_x.numero, ''), v_x.id::text),
        jsonb_build_object('extended_rental', v_r.numero, 'new_end', p_new_end));
      v_cancelled := v_cancelled + 1;
    end loop;
    perform set_config('m3ak.system', '0', true);
  end if;

  select coalesce(max(numero), 0) + 1 into v_numero from public.avenants where rental_id = p_rental_id;
  begin
    -- Les dates changent : le serveur recalcule durée, accessoires et prix (déclencheurs existants).
    perform set_config('m3ak.system', '1', true);
    update public.rentals set date_fin_prevue = p_new_end where id = p_rental_id;
    select * into v_after from public.rentals where id = p_rental_id;
    if v_late.is_late then
      -- Le calcul normal compte tous les jours depuis l'ancienne fin (retard compris, au prix du jour). On le remplace par :
      -- frais de retard (règle de l'agence) + jours à partir d'aujourd'hui. L'écart est écrit en frais ou en remise, avec son motif.
      v_delta := round(v_late.desired_extra - (coalesce(v_after.prix_total, 0) - coalesce(v_r.prix_total, 0)), 2);
      if v_delta > 0 then
        update public.rentals set frais_supplementaires = coalesce(frais_supplementaires, 0) + v_delta,
               frais_libelle = coalesce(nullif(btrim(frais_libelle), ''), 'Retard') where id = p_rental_id;
      elsif v_delta < 0 then
        update public.rentals set remise_montant = coalesce(remise_montant, 0) - v_delta,
               remise_libelle = coalesce(nullif(btrim(remise_libelle), ''), 'Ajustement retard') where id = p_rental_id;
      end if;
      select * into v_after from public.rentals where id = p_rental_id;
    end if;
    perform set_config('m3ak.system', '0', true);
  exception when exclusion_violation then
    perform set_config('m3ak.system', '0', true);
    raise exception 'extend_conflict';
  end;

  insert into public.avenants (id, agency_id, rental_id, numero, ancien_retour, nouveau_retour, jours_en_plus, montant_en_plus, mode, paiement, statut,
                               client_signature_path, signed_at, signed_by, created_by)
  values (v_id, v_r.agency_id, p_rental_id, v_numero, v_r.date_fin_prevue, p_new_end,
          coalesce(v_after.duree_jours, 0) - coalesce(v_r.duree_jours, 0), round(coalesce(v_after.prix_total, 0) - coalesce(v_r.prix_total, 0), 2),
          p_mode, p_pay_when, case when p_mode = 'present' then 'signe' else 'accord_distance' end,
          case when p_mode = 'present' then p_signature_path end, case when p_mode = 'present' then now() end,
          case when p_mode = 'present' then auth.uid() end, auth.uid());

  perform public.audit_event(v_r.agency_id, 'avenant_created', p_rental_id::text, jsonb_build_object(
    'numero', v_numero, 'mode', p_mode, 'old_end', v_r.date_fin_prevue, 'new_end', p_new_end, 'paiement', p_pay_when,
    'late_minutes', case when v_late.is_late then v_late.minutes end, 'cancelled_reservations', v_cancelled));
  return jsonb_build_object('avenant_id', v_id, 'numero', v_numero);
end;
$$;
revoke all on function public.extend_rental(uuid, timestamptz, text, text, text, boolean) from public, anon;
grant execute on function public.extend_rental(uuid, timestamptz, text, text, text, boolean) to authenticated;
