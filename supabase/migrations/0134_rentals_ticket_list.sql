-- M3ak — liste des locations en billets : pagination et compteurs CÔTÉ SERVEUR, à partir du statut affiché (rental_display_status).
--   * rentals_filter_counts() : tous les compteurs (filtres + 3 compteurs du haut) en UNE seule requête.
--   * list_rentals_page(filtre, page, par_page) : une page de 10 billets (ordre d'urgence) + total pour « Locations 1 à 10 sur 48 ».
--   Les deux lisent la vue rentals_v : mêmes lignes que l'application, montants masqués selon can_see_amounts (aucun montant n'est calculé ici).
-- Filtres : toutes, actives (retard + route + à clôturer), retard, route (sur la route + retour aujourd'hui), aujourdhui, cloturer, venir, termine, annulee.
-- Filtres venus de l'accueil (touche sur un chiffre), avec une période [p_from, p_to[ choisie sur le téléphone :
--   periode_actives (louées pendant la période ; sur « aujourd'hui » : en cours), periode_departs, periode_retours (non annulées, départ/retour réel sinon prévu dans la période),
--   avenir (pas encore parties, départ prévu dans la période), attente (en attente de confirmation).

create or replace function public.rentals_filter_counts()
returns table(toutes bigint, actives bigint, retard bigint, route bigint, aujourdhui bigint, cloturer bigint, venir bigint, termine bigint, annulee bigint)
language sql
stable
set search_path = public
as $$
  select
    count(*),
    count(*) filter (where display_status in ('en_retard', 'sur_la_route', 'retour_aujourdhui', 'a_cloturer')),
    count(*) filter (where display_status = 'en_retard'),
    count(*) filter (where display_status in ('sur_la_route', 'retour_aujourdhui')),
    count(*) filter (where display_status = 'retour_aujourdhui'),
    count(*) filter (where display_status = 'a_cloturer'),
    count(*) filter (where display_status = 'a_venir'),
    count(*) filter (where display_status = 'terminee'),
    count(*) filter (where display_status = 'annulee')
  from public.rentals_v
  where auth.uid() is not null;
$$;

create or replace function public.list_rentals_page(p_filter text default 'toutes', p_page integer default 1, p_per integer default 10, p_from timestamptz default null, p_to timestamptz default null)
returns table(
  id uuid, numero text, statut text, display_status text,
  customer_name text, customer_phone text, vehicle_label text, plate text,
  date_debut_prevue timestamptz, date_fin_prevue timestamptz, date_depart_reel timestamptz, date_retour_reel timestamptz,
  duree_jours integer, contract_status text, deposit_status text, caution_montant numeric, montant_retenu numeric,
  amounts_visible boolean, total_count bigint)
language sql
stable
set search_path = public
as $$
  with base as (
    select r.*,
      case r.display_status
        when 'en_retard' then 1 when 'retour_aujourdhui' then 2 when 'sur_la_route' then 3 when 'a_cloturer' then 4
        when 'a_venir' then 5 when 'terminee' then 6 else 7 end as rank
    from public.rentals_v r
    where auth.uid() is not null
      and case coalesce(p_filter, 'toutes')
        when 'toutes' then true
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
    c.nom_complet::text, c.telephone::text, trim(coalesce(v.marque, '') || ' ' || coalesce(v.modele, '')), v.immatriculation::text,
    b.date_debut_prevue, b.date_fin_prevue, b.date_depart_reel, b.date_retour_reel,
    b.duree_jours, ct.statut::text, d.statut::text, b.caution_montant, d.montant_retenu,
    b.amounts_visible, count(*) over ()
  from base b
  left join public.customers c on c.id = b.customer_id
  left join public.vehicles_v v on v.id = b.vehicle_id
  left join lateral (select x.statut from public.contracts x where x.rental_id = b.id order by x.created_at desc limit 1) ct on true
  left join public.deposits_v d on d.rental_id = b.id
  order by b.rank,
    case when b.rank in (1, 2, 3) then b.date_fin_prevue end asc,
    case when b.rank = 4 then b.date_retour_reel end desc nulls last,
    case when b.rank = 5 then b.date_debut_prevue end asc,
    case when b.rank >= 6 then b.date_fin_prevue end desc,
    b.id
  offset greatest(0, (greatest(1, coalesce(p_page, 1)) - 1) * least(50, greatest(1, coalesce(p_per, 10))))
  limit least(50, greatest(1, coalesce(p_per, 10)));
$$;

revoke all on function public.rentals_filter_counts(), public.list_rentals_page(text, integer, integer, timestamptz, timestamptz) from public, anon;
grant execute on function public.rentals_filter_counts(), public.list_rentals_page(text, integer, integer, timestamptz, timestamptz) to authenticated;
