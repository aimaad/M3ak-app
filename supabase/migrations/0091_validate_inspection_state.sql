-- M3ak — « Valider l'état » : transforme les détections CONFIRMÉES d'une inspection v2 en dommages de la carte de la voiture.
--
-- * Refuse tant qu'une détection n'a pas reçu de décision (confirmée ou écartée avec raison) : l'IA propose, l'humain décide.
-- * Départ ou état de référence : un nouveau dommage est rattaché à l'AGENCE (il existait avant le client, il ne lui est pas facturé).
-- * Retour : un nouveau dommage est rattaché à la LOCATION. Un dommage déjà connu n'est pas recréé : on garde le lien.
-- * Passe l'inspection à « analysée » (heure du serveur) ; la signature du client reste une étape séparée.
create or replace function public.validate_inspection_state(p_inspection_id uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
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

  for v_f in select * from public.inspection_findings where inspection_id = p_inspection_id and decision = 'confirme' and vehicle_damage_id is null loop
    if v_f.matches_damage_id is not null then
      v_damage := v_f.matches_damage_id;
    else
      insert into public.vehicle_damages (
        agency_id, vehicle_id, zone, type, gravite, source, first_seen_inspection_id, attribution, attributed_rental_id,
        before_inspection_id, after_inspection_id, after_photo_id, confirmed_by, confirmed_at
      ) values (
        v_insp.agency_id, v_insp.vehicle_id, v_f.zone, v_f.type, v_f.gravite, 'inspection', p_inspection_id,
        case when v_insp.type = 'retour' and v_insp.rental_id is not null then 'location' else 'agence' end,
        case when v_insp.type = 'retour' then v_insp.rental_id else null end,
        null, p_inspection_id, v_f.photo_id, v_f.decided_by, v_f.decided_at
      ) returning id into v_damage;
      v_created := v_created + 1;
    end if;
    update public.inspection_findings set vehicle_damage_id = v_damage where id = v_f.id;
  end loop;

  if v_insp.etat is distinct from 'analysee' then
    update public.inspections set etat = 'analysee', finished_at = coalesce(finished_at, now()) where id = p_inspection_id;
  end if;
  perform public.audit_inspection(p_inspection_id, 'state_validated', jsonb_build_object('new_damages', v_created));
  return v_created;
end;
$$;
revoke all on function public.validate_inspection_state(uuid) from public;
grant execute on function public.validate_inspection_state(uuid) to authenticated;
