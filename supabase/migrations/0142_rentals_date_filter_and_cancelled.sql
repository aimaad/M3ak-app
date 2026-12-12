-- M3ak — liste des locations : filtre de dates, locations annulées (date, motif, auteur), recherche déjà par CTR (0141).
--   * rental_in_period(...) : LA règle de chevauchement, la même pour le filtre de dates de la page Locations et pour les chiffres de l'accueil
--     (filtre « periode_actives » réécrit pour l'utiliser). Une location est retenue si sa période chevauche la période choisie :
--       - pas encore partie : du départ prévu au retour prévu ;
--       - en cours : du départ réel jusqu'à « maintenant » (ou au retour prévu s'il est plus tard) ; un retard d'octobre reste donc visible avec « Aujourd'hui » ;
--       - terminée : du départ réel au retour réel.
--   * rentals_filter_counts(p_date_from, p_date_to) : les 9 compteurs, sur la période choisie (sans période : comme avant).
--   * list_rentals_page(..., p_date_from, p_date_to) : filtre de dates en plus ; nouvelles colonnes cancelled_at / cancel_reason / cancelled_by (prénom seul) pour les annulées.
--   * rental_cancellation(id) : date, motif (annulation du départ) et prénom de qui a annulé ; SECURITY DEFINER car le journal n'est pas lisible par tous.
--   Aucun montant n'est ajouté ; les droits sur les montants restent ceux de rentals_v / deposits_v.

create or replace function public.rental_in_period(p_statut text, p_debut timestamptz, p_fin timestamptz, p_depart timestamptz, p_retour timestamptz, p_from timestamptz, p_to timestamptz)
returns boolean
language sql
stable
set search_path = public
as $$
  select case when p_from is null and p_to is null then true
    else t.e > t.s and (p_to is null or t.s < p_to) and (p_from is null or t.e > p_from) end
  from (select
    case when p_statut in ('en_cours', 'terminee') then coalesce(p_depart, p_debut) else p_debut end as s,
    case when p_statut = 'en_cours' then coalesce(p_retour, greatest(now(), p_fin))
      when p_statut = 'terminee' then coalesce(p_retour, p_fin)
      else p_fin end as e) t;
$$;
revoke all on function public.rental_in_period(text, timestamptz, timestamptz, timestamptz, timestamptz, timestamptz, timestamptz) from public, anon;
grant execute on function public.rental_in_period(text, timestamptz, timestamptz, timestamptz, timestamptz, timestamptz, timestamptz) to authenticated;

create or replace function public.rental_cancellation(p_rental_id uuid)
returns table (cancelled_at timestamptz, motif text, first_name text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v record;
begin
  select id, agency_id, numero, statut into v from public.rentals where id = p_rental_id;
  if v.id is null or v.statut::text <> 'annulee' or auth.uid() is null or not public.can_access_rental(v.id) then
    return;
  end if;
  return query
    select coalesce(dc.cancelled_at, l.created_at), dc.motif, nullif(split_part(btrim(coalesce(l.actor_name, '')), ' ', 1), '')
    from (select 1) x
    left join public.rental_departure_cancellations dc on dc.rental_id = v.id
    left join lateral (
      select a.created_at, a.actor_name from public.agency_audit_log a
      where a.agency_id = v.agency_id and a.action in ('rental_cancelled', 'rental_departure_cancelled')
        and a.target_label in (coalesce(nullif(v.numero, ''), v.id::text), v.id::text)
      order by a.created_at desc limit 1) l on true;
end;
$$;
revoke all on function public.rental_cancellation(uuid) from public, anon;
grant execute on function public.rental_cancellation(uuid) to authenticated;

drop function if exists public.rentals_filter_counts();
create or replace function public.rentals_filter_counts(p_date_from timestamptz default null, p_date_to timestamptz default null)
returns table(toutes bigint, actives bigint, retard bigint, route bigint, aujourdhui bigint, cloturer bigint, venir bigint, termine bigint, annulee bigint)
language sql
stable
set search_path = public
as $$
  select
    count(*) filter (where display_status <> 'annulee'),
    count(*) filter (where display_status in ('en_retard', 'sur_la_route', 'retour_aujourdhui', 'a_cloturer')),
    count(*) filter (where display_status = 'en_retard'),
    count(*) filter (where display_status in ('sur_la_route', 'retour_aujourdhui')),
    count(*) filter (where display_status = 'retour_aujourdhui'),
    count(*) filter (where display_status = 'a_cloturer'),
    count(*) filter (where display_status = 'a_venir'),
    count(*) filter (where display_status = 'terminee'),
    count(*) filter (where display_status = 'annulee')
  from public.rentals_v
  where auth.uid() is not null
    and public.rental_in_period(statut::text, date_debut_prevue, date_fin_prevue, date_depart_reel, date_retour_reel, p_date_from, p_date_to);
$$;
revoke all on function public.rentals_filter_counts(timestamptz, timestamptz) from public, anon;
grant execute on function public.rentals_filter_counts(timestamptz, timestamptz) to authenticated;

drop function if exists public.list_rentals_page(text, integer, integer, timestamptz, timestamptz, text);

create or replace function public.list_rentals_page(p_filter text default 'toutes', p_page integer default 1, p_per integer default 10, p_from timestamptz default null, p_to timestamptz default null, p_search text default null, p_date_from timestamptz default null, p_date_to timestamptz default null)
returns table(
  id uuid, numero text, statut text, display_status text,
  customer_name text, customer_phone text, vehicle_id uuid, vehicle_label text, plate text, photo_path text,
  date_debut_prevue timestamptz, date_fin_prevue timestamptz, date_depart_reel timestamptz, date_retour_reel timestamptz,
  duree_jours integer, contract_status text, deposit_status text, caution_montant numeric, montant_retenu numeric,
  payment_status text, balance_due numeric, acompte_prevu numeric, closure_reason text, retention_proposed numeric,
  cancelled_at timestamptz, cancel_reason text, cancelled_by text,
  amounts_visible boolean, total_count bigint)
language sql
stable
set search_path = public
as $$
  with q as (
    select nullif(regexp_replace(lower(coalesce(p_search, '')), '[^[:alnum:]؀-ۿ]', '', 'g'), '') as k,
      nullif(btrim(coalesce(p_search, '')), '') as raw
  ),
  base as (
    select r.*,
      case r.display_status
        when 'en_retard' then 1 when 'retour_aujourdhui' then 2 when 'sur_la_route' then 3 when 'a_cloturer' then 4
        when 'a_venir' then 5 when 'terminee' then 6 else 7 end as rank
    from public.rentals_v r, q
    where auth.uid() is not null
      and public.rental_in_period(r.statut::text, r.date_debut_prevue, r.date_fin_prevue, r.date_depart_reel, r.date_retour_reel, p_date_from, p_date_to)
      and (q.raw is null or exists (
        select 1 from public.customers c2 where c2.id = r.customer_id and c2.nom_complet ilike '%' || q.raw || '%'
      ) or r.numero ilike '%' || q.raw || '%' or exists (
        select 1 from public.contracts ct2 where ct2.rental_id = r.id and ct2.numero ilike '%' || q.raw || '%'
      ) or exists (
        select 1 from public.vehicles_v v2 where v2.id = r.vehicle_id
          and q.k is not null and regexp_replace(lower(v2.immatriculation), '[^[:alnum:]؀-ۿ]', '', 'g') like '%' || q.k || '%'
      ))
      and case coalesce(p_filter, 'toutes')
        -- « toutes » ne montre pas les annulées, sauf quand on cherche.
        when 'toutes' then (r.display_status <> 'annulee' or q.raw is not null)
        when 'traiter' then r.display_status in ('en_retard', 'a_cloturer')
        when 'actives' then r.display_status in ('en_retard', 'sur_la_route', 'retour_aujourdhui', 'a_cloturer')
        when 'retard' then r.display_status = 'en_retard'
        when 'route' then r.display_status in ('sur_la_route', 'retour_aujourdhui')
        when 'aujourdhui' then r.display_status = 'retour_aujourdhui'
        when 'cloturer' then r.display_status = 'a_cloturer'
        when 'venir' then r.display_status = 'a_venir'
        when 'termine' then r.display_status = 'terminee'
        when 'annulee' then r.display_status = 'annulee'
        when 'periode_actives' then case
          when p_to - p_from <= interval '1 day' then r.statut::text = 'en_cours'
          else r.statut::text in ('en_cours', 'terminee')
            and public.rental_in_period(r.statut::text, r.date_debut_prevue, r.date_fin_prevue, r.date_depart_reel, r.date_retour_reel, p_from, p_to)
          end
        when 'periode_departs' then r.statut::text <> 'annulee' and coalesce(r.date_depart_reel, r.date_debut_prevue) >= p_from and coalesce(r.date_depart_reel, r.date_debut_prevue) < p_to
        when 'periode_retours' then r.statut::text <> 'annulee' and coalesce(r.date_retour_reel, r.date_fin_prevue) >= p_from and coalesce(r.date_retour_reel, r.date_fin_prevue) < p_to
        when 'avenir' then r.statut::text in ('confirmee', 'reservee', 'en_attente_confirmation') and r.date_debut_prevue >= p_from and r.date_debut_prevue < p_to
        when 'attente' then r.statut::text = 'en_attente_confirmation'
        else false end
  )
  select b.id, b.numero::text, b.statut::text, b.display_status,
    c.nom_complet::text, c.telephone::text, b.vehicle_id, trim(coalesce(v.marque, '') || ' ' || coalesce(v.modele, '')), v.immatriculation::text,
    v.photos -> 0 ->> 'path',
    b.date_debut_prevue, b.date_fin_prevue, b.date_depart_reel, b.date_retour_reel,
    b.duree_jours, ct.statut::text, d.statut::text, b.caution_montant, d.montant_retenu,
    b.statut_paiement::text, b.balance_due, b.acompte_prevu,
    case when b.display_status <> 'a_cloturer' then null
      when s.id is not null and s.validated_at is null then 'retenue'
      when d.statut::text in ('bloquee', 'partiellement_retenue') then 'caution'
      else 'paiement' end,
    case when b.amounts_visible and s.validated_at is null then s.total_retained end,
    cx.cancelled_at, cx.motif, cx.first_name,
    b.amounts_visible, count(*) over ()
  from base b
  left join public.customers c on c.id = b.customer_id
  left join public.vehicles_v v on v.id = b.vehicle_id
  left join lateral (select x.statut from public.contracts x where x.rental_id = b.id order by x.created_at desc limit 1) ct on true
  left join public.deposits_v d on d.rental_id = b.id
  left join public.deposit_settlements s on s.rental_id = b.id
  left join lateral (select * from public.rental_cancellation(b.id)) cx on b.display_status = 'annulee'
  order by b.rank,
    case when b.rank in (1, 2, 3) then b.date_fin_prevue end asc,
    case when b.rank = 4 then b.date_retour_reel end desc nulls last,
    case when b.rank = 5 then b.date_debut_prevue end asc,
    case when b.rank >= 6 then b.date_fin_prevue end desc,
    b.id
  offset greatest(0, (greatest(1, coalesce(p_page, 1)) - 1) * least(50, greatest(1, coalesce(p_per, 10))))
  limit least(50, greatest(1, coalesce(p_per, 10)));
$$;

revoke all on function public.list_rentals_page(text, integer, integer, timestamptz, timestamptz, text, timestamptz, timestamptz) from public, anon;
grant execute on function public.list_rentals_page(text, integer, integer, timestamptz, timestamptz, text, timestamptz, timestamptz) to authenticated;
