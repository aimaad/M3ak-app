-- M3ak — « Avancer le départ à aujourd'hui » : disponibilité vérifiée, durée visible, prix à garder ou à recalculer.
--   * advance_rental_start_to_today vérifie que la voiture est libre sur la nouvelle période (maintenant → ancien début) ;
--     en cas de conflit : erreur « advance_conflict: <client>|<début>|<fin> » (dates locales Africa/Casablanca, AAAA-MM-JJTHH:MM).
--   * Elle renvoie { duree_old, duree_new, review } et GARDE le prix. Si la durée change, une ligne « prix à revoir » est créée.
--   * recalculate_rental_price (droit « Modifier les montants ») : recalcul serveur depuis les tarifs, avec historique ; keep_rental_price : garder.
--   * « Prix à revoir » n'est lisible que par qui peut modifier les montants (Priorités de l'accueil).

create table if not exists public.rental_price_reviews (
  rental_id uuid primary key references public.rentals (id) on delete cascade,
  agency_id uuid not null references public.agencies (id) on delete cascade,
  reason text not null check (reason in ('start_advanced')),
  duree_old int,
  duree_new int,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create index if not exists rental_price_reviews_agency_idx on public.rental_price_reviews (agency_id);
alter table public.rental_price_reviews enable row level security;
drop policy if exists rental_price_reviews_select on public.rental_price_reviews;
create policy rental_price_reviews_select on public.rental_price_reviews for select to authenticated using (public.is_agency_member(agency_id) and public.can_edit_amounts(agency_id));
drop trigger if exists zzz_agency_match_rental_id on public.rental_price_reviews;
create trigger zzz_agency_match_rental_id before insert or update of agency_id, rental_id on public.rental_price_reviews
  for each row execute function public.enforce_agency_matches_parent('rentals', 'rental_id', 'id');
revoke all on public.rental_price_reviews from public, anon, authenticated;
grant select on public.rental_price_reviews to authenticated;

drop function if exists public.advance_rental_start_to_today(uuid);
create or replace function public.advance_rental_start_to_today(p_rental_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r public.rentals%rowtype;
  v_now timestamptz := now();
  v_c record;
  v_new_duree int;
  v_review boolean;
begin
  if auth.uid() is null or not public.can_access_rental(p_rental_id) then raise exception 'rental_not_found'; end if;
  select * into v_r from public.rentals where id = p_rental_id;
  if v_r.statut not in ('confirmee', 'reservee') then raise exception 'rental_departure_already_recorded_or_invalid_state: %', v_r.statut; end if;
  if (v_r.date_debut_prevue at time zone 'Africa/Casablanca')::date = (v_now at time zone 'Africa/Casablanca')::date then
    return jsonb_build_object('duree_old', v_r.duree_jours, 'duree_new', v_r.duree_jours, 'review', false);
  end if;
  if v_r.date_fin_prevue <= v_now then raise exception 'rental_end_in_past'; end if;

  -- Disponibilité de la voiture sur la nouvelle période (maintenant → ancien début), comme pour une prolongation.
  select r.id, coalesce(c.nom_complet, '—') as client, r.date_debut_prevue as debut, r.date_fin_prevue as fin into v_c
    from public.rentals r left join public.customers c on c.id = r.customer_id
   where r.vehicle_id = v_r.vehicle_id and r.id <> p_rental_id and r.statut in ('reservee', 'confirmee', 'en_cours')
     and tstzrange(r.date_debut_prevue, r.date_fin_prevue, '[)') && tstzrange(v_now, v_r.date_debut_prevue, '[)')
   order by r.date_debut_prevue limit 1;
  if v_c.id is not null then
    raise exception 'advance_conflict: %|%|%', v_c.client,
      to_char(v_c.debut at time zone 'Africa/Casablanca', 'YYYY-MM-DD"T"HH24:MI'), to_char(v_c.fin at time zone 'Africa/Casablanca', 'YYYY-MM-DD"T"HH24:MI');
  end if;

  perform set_config('m3ak.system', '1', true);
  update public.rentals set date_debut_prevue = v_now where id = p_rental_id;
  select duree_jours into v_new_duree from public.rentals where id = p_rental_id;
  -- Le prix est GARDÉ : on remet exactement les anciens montants. La durée, elle, suit les dates (elle est vraie) ; « prix à revoir » signale l'écart.
  update public.rentals set prix_jour_applique = v_r.prix_jour_applique,
         sous_total = v_r.sous_total, prix_total = v_r.prix_total
   where id = p_rental_id;
  perform set_config('m3ak.system', '0', true);

  v_review := v_new_duree is distinct from v_r.duree_jours;
  if v_review then
    insert into public.rental_price_reviews (rental_id, agency_id, reason, duree_old, duree_new, created_by)
    values (p_rental_id, v_r.agency_id, 'start_advanced', v_r.duree_jours, v_new_duree, auth.uid())
    on conflict (rental_id) do update set duree_new = excluded.duree_new, created_by = excluded.created_by, created_at = now();
  end if;

  perform public.audit_event(v_r.agency_id, 'rental_start_advanced', p_rental_id::text, jsonb_build_object(
    'changed_at', v_now, 'debut_old', v_r.date_debut_prevue, 'debut_new', v_now, 'prix_inchange', true,
    'duree_old', v_r.duree_jours, 'duree_new', v_new_duree));
  return jsonb_build_object('duree_old', v_r.duree_jours, 'duree_new', v_new_duree, 'review', v_review);
end;
$$;
revoke all on function public.advance_rental_start_to_today(uuid) from public, anon;
grant execute on function public.advance_rental_start_to_today(uuid) to authenticated;

-- Recalcul serveur du prix depuis les tarifs (même formule que le déclencheur de prix).
create or replace function public.recalculate_rental_price(p_rental_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r public.rentals%rowtype;
  v_base record;
  v_total numeric;
begin
  if auth.uid() is null or not public.can_access_rental(p_rental_id) then raise exception 'rental_not_found'; end if;
  select * into v_r from public.rentals where id = p_rental_id;
  if not public.can_edit_amounts(v_r.agency_id) then raise exception 'amounts_edit_not_allowed'; end if;
  if v_r.statut in ('terminee', 'annulee') then raise exception 'rental_not_editable'; end if;
  select * into v_base from public.rental_base_price(v_r.vehicle_id, v_r.date_debut_prevue, v_r.date_fin_prevue);
  v_total := greatest(0, round(v_base.sous_total + coalesce(v_r.frais_supplementaires, 0) + coalesce(v_r.accessoires_total, 0) - coalesce(v_r.remise_montant, 0), 2));
  perform set_config('m3ak.system', '1', true);
  update public.rentals set duree_jours = v_base.duree, prix_jour_applique = round(v_base.sous_total / v_base.duree, 2),
         sous_total = round(v_base.sous_total, 2), prix_total = v_total
   where id = p_rental_id;
  perform set_config('m3ak.system', '0', true);
  delete from public.rental_price_reviews where rental_id = p_rental_id;
  perform public.audit_event(v_r.agency_id, 'rental_price_changed', p_rental_id::text, jsonb_build_object(
    'changed_at', now(), 'motif', 'recalcul', 'duree_old', v_r.duree_jours, 'duree_new', v_base.duree,
    'prix_total_old', v_r.prix_total, 'prix_total_new', v_total));
end;
$$;

create or replace function public.keep_rental_price(p_rental_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_agency uuid;
begin
  if auth.uid() is null or not public.can_access_rental(p_rental_id) then raise exception 'rental_not_found'; end if;
  select agency_id into v_agency from public.rentals where id = p_rental_id;
  if not public.can_edit_amounts(v_agency) then raise exception 'amounts_edit_not_allowed'; end if;
  delete from public.rental_price_reviews where rental_id = p_rental_id;
  perform public.audit_event(v_agency, 'rental_price_kept', p_rental_id::text, jsonb_build_object('changed_at', now(), 'motif', 'depart_avance'));
end;
$$;

revoke all on function public.recalculate_rental_price(uuid) from public, anon;
revoke all on function public.keep_rental_price(uuid) from public, anon;
grant execute on function public.recalculate_rental_price(uuid), public.keep_rental_price(uuid) to authenticated;
