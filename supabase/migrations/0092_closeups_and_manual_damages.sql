-- M3ak — gros plans des dommages et dommages ajoutés à la main.
-- Chaque nouveau dommage confirmé doit être documenté par un gros plan pris avec la caméra de l'app.
--
-- * `inspection_findings.closeup_photo_id` : le gros plan (photo de type `closeup`) rattaché à la détection.
-- * `attach_closeup(finding, photo)` : rattache le gros plan ; le serveur vérifie que les deux appartiennent à la MÊME inspection.
-- * `validate_inspection_state` : refuse de valider tant qu'un dommage nouveau (ou de référence) confirmé n'a pas son gros plan.
--   Le gros plan devient la photo « après » du dommage dans la carte.
-- `add_manual_finding` : une personne ajoute un dommage à la main (zone, type, gravité) ; il est marqué « manuel », tracé au journal, et
--   exige lui aussi un gros plan. Dans la carte de la voiture il garde la source « manuel ».
-- Aucune donnée existante n'est modifiée ou supprimée.
alter table public.inspection_findings
  add column if not exists closeup_photo_id uuid references public.inspection_v2_photos (id) on delete set null;

create or replace function public.attach_closeup(p_finding_id uuid, p_photo_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_f public.inspection_findings%rowtype;
  v_photo public.inspection_v2_photos%rowtype;
  v_etat text;
begin
  select * into v_f from public.inspection_findings where id = p_finding_id;
  if not found then raise exception 'finding_not_found'; end if;
  if not public.is_agency_member(v_f.agency_id) then raise exception 'forbidden'; end if;
  select * into v_photo from public.inspection_v2_photos where id = p_photo_id;
  if not found or v_photo.inspection_id <> v_f.inspection_id or v_photo.kind <> 'closeup' then raise exception 'closeup_invalid'; end if;
  select etat into v_etat from public.inspections where id = v_f.inspection_id;
  if v_etat = 'signee' then raise exception 'inspection_signed_immutable'; end if;
  if v_f.closeup_photo_id is not null then return; end if;     -- le premier gros plan reste : une preuve ne se remplace pas
  update public.inspection_findings set closeup_photo_id = p_photo_id where id = p_finding_id;
  perform public.audit_inspection(v_f.inspection_id, 'closeup_attached', jsonb_build_object('finding_id', p_finding_id, 'photo_id', p_photo_id));
end;
$$;
revoke all on function public.attach_closeup(uuid, uuid) from public;
grant execute on function public.attach_closeup(uuid, uuid) to authenticated;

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
        case when v_insp.type = 'retour' and v_insp.rental_id is not null then 'location' else 'agence' end,
        case when v_insp.type = 'retour' then v_insp.rental_id else null end,
        null, p_inspection_id, coalesce(v_f.closeup_photo_id, v_f.photo_id), v_f.decided_by, v_f.decided_at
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

create or replace function public.add_manual_finding(p_inspection_id uuid, p_zone text, p_type text, p_gravite text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_insp public.inspections%rowtype;
  v_id uuid;
begin
  select * into v_insp from public.inspections where id = p_inspection_id;
  if not found or v_insp.version <> 2 then raise exception 'inspection_not_found'; end if;
  if not public.is_agency_member(v_insp.agency_id) then raise exception 'forbidden'; end if;
  if v_insp.etat = 'signee' then raise exception 'inspection_signed_immutable'; end if;
  if p_zone not in ('pare_choc_avant', 'pare_choc_arriere', 'capot', 'toit', 'coffre', 'aile_avant_gauche', 'aile_avant_droit', 'aile_arriere_gauche', 'aile_arriere_droit',
      'portiere_avant_gauche', 'portiere_avant_droit', 'portiere_arriere_gauche', 'portiere_arriere_droit', 'pare_brise', 'lunette_arriere', 'vitre',
      'retroviseur_gauche', 'retroviseur_droit', 'calandre', 'phare_avant', 'feu_arriere', 'bas_de_caisse',
      'jante_avant_gauche', 'jante_avant_droit', 'jante_arriere_gauche', 'jante_arriere_droit',
      'tableau_de_bord', 'siege_avant', 'siege_arriere', 'coffre_interieur', 'interieur', 'autre') then raise exception 'zone_invalid'; end if;
  if p_type not in ('rayure', 'bosse', 'eclat', 'fissure', 'jante_frottee', 'tache', 'brulure', 'piece_manquante') then raise exception 'type_invalid'; end if;
  if p_gravite not in ('leger', 'modere', 'grave') then raise exception 'gravite_invalid'; end if;
  insert into public.inspection_findings (inspection_id, agency_id, zone, type, gravite, confidence, to_verify, decision, decided_by, decided_at, manual)
  values (p_inspection_id, v_insp.agency_id, p_zone, p_type, p_gravite, 1, false, 'confirme', auth.uid(), now(), true)
  returning id into v_id;
  perform public.audit_inspection(p_inspection_id, 'manual_damage_added', jsonb_build_object('finding_id', v_id, 'zone', p_zone, 'type', p_type, 'gravite', p_gravite));
  return v_id;
end;
$$;
revoke all on function public.add_manual_finding(uuid, text, text, text) from public;
grant execute on function public.add_manual_finding(uuid, text, text, text) to authenticated;
