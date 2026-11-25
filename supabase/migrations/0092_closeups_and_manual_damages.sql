-- M3ak — gros plans des dommages : chaque nouveau dommage confirmé doit être documenté par un gros plan pris avec la caméra de l'app.
--
-- * `inspection_findings.closeup_photo_id` : le gros plan (photo de type `closeup`) rattaché à la détection.
-- * `attach_closeup(finding, photo)` : rattache le gros plan ; le serveur vérifie que les deux appartiennent à la MÊME inspection.
-- * `validate_inspection_state` : refuse de valider tant qu'un dommage nouveau (ou de référence) confirmé n'a pas son gros plan.
--   Le gros plan devient la photo « après » du dommage dans la carte.
-- Aucune donnée existante n'est modifiée ou supprimée.
alter table public.inspection_findings
  add column if not exists closeup_photo_id uuid references public.inspection_photos (id) on delete set null;

create or replace function public.attach_closeup(p_finding_id uuid, p_photo_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_f public.inspection_findings%rowtype;
  v_photo public.inspection_photos%rowtype;
  v_etat text;
begin
  select * into v_f from public.inspection_findings where id = p_finding_id;
  if not found then raise exception 'finding_not_found'; end if;
  if not public.is_agency_member(v_f.agency_id) then raise exception 'forbidden'; end if;
  select * into v_photo from public.inspection_photos where id = p_photo_id;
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
        v_insp.agency_id, v_insp.vehicle_id, v_f.zone, v_f.type, v_f.gravite, 'inspection', p_inspection_id,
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
