-- M3ak — la recherche de la liste des locations accepte aussi le numéro de contrat (CTR-2026-00001) : la location correspondante s'affiche.
--   Le numéro de contrat n'est pas un montant ; la lecture de `contracts` reste soumise à la sécurité par agence (RLS).
--   Même signature que dans 0140 : `create or replace`, droits inchangés.

create or replace function public.list_rentals_page(p_filter text default 'toutes', p_page integer default 1, p_per integer default 10, p_from timestamptz default null, p_to timestamptz default null, p_search text default null)
returns table(
  id uuid, numero text, statut text, display_status text,
  customer_name text, customer_phone text, vehicle_id uuid, vehicle_label text, plate text, photo_path text,
  date_debut_prevue timestamptz, date_fin_prevue timestamptz, date_depart_reel timestamptz, date_retour_reel timestamptz,
  duree_jours integer, contract_status text, deposit_status text, caution_montant numeric, montant_retenu numeric,
  payment_status text, balance_due numeric, acompte_prevu numeric, closure_reason text, retention_proposed numeric,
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
            and coalesce(r.date_depart_reel, r.date_debut_prevue) < p_to
            and coalesce(r.date_retour_reel, case when r.statut::text = 'en_cours' then now() else r.date_fin_prevue end) > p_from
            and coalesce(r.date_retour_reel, case when r.statut::text = 'en_cours' then now() else r.date_fin_prevue end) > coalesce(r.date_depart_reel, r.date_debut_prevue)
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
    b.amounts_visible, count(*) over ()
  from base b
  left join public.customers c on c.id = b.customer_id
  left join public.vehicles_v v on v.id = b.vehicle_id
  left join lateral (select x.statut from public.contracts x where x.rental_id = b.id order by x.created_at desc limit 1) ct on true
  left join public.deposits_v d on d.rental_id = b.id
  left join public.deposit_settlements s on s.rental_id = b.id
  order by b.rank,
    case when b.rank in (1, 2, 3) then b.date_fin_prevue end asc,
    case when b.rank = 4 then b.date_retour_reel end desc nulls last,
    case when b.rank = 5 then b.date_debut_prevue end asc,
    case when b.rank >= 6 then b.date_fin_prevue end desc,
    b.id
  offset greatest(0, (greatest(1, coalesce(p_page, 1)) - 1) * least(50, greatest(1, coalesce(p_per, 10))))
  limit least(50, greatest(1, coalesce(p_per, 10)));
$$;
