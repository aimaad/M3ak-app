-- M3ak — liste des locations « portefeuille de billets » (remplace la liste de 0134).
--   * rentals_filter_counts() : « toutes » ne compte plus les annulées (elles restent trouvables par la recherche, et ont leur compteur).
--   * list_rentals_page(...) : nouveau paramètre de recherche (client, plaque ou référence, côté serveur) ; filtre « traiter » (en retard puis à clôturer) ;
--     colonnes en plus pour le billet ouvert : véhicule et photo principale, ce qui bloque la clôture, paiement, retenue proposée.
--   Montants : toujours masqués par rentals_v / deposits_v ; la retenue proposée est lue sous RLS (can_validate_settlement ou can_see_amounts) ET masquée sans droit.
--   « closure_reason » n'est PAS un montant (retenue à valider, caution à rendre ou paiement à encaisser) : même règle que rental_closure_pending.

create or replace function public.rentals_filter_counts()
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
  where auth.uid() is not null;
$$;

drop function if exists public.list_rentals_page(text, integer, integer, timestamptz, timestamptz);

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

revoke all on function public.rentals_filter_counts(), public.list_rentals_page(text, integer, integer, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.rentals_filter_counts(), public.list_rentals_page(text, integer, integer, timestamptz, timestamptz, text) to authenticated;

-- ------------------------------------------------------------------ « Appeler et relancer » : une note dans l'historique de la location
-- Écrite par le serveur (auteur et heure du serveur) ; un seul appel enregistré toutes les 5 minutes pour une même location (pas de doublon si on retouche le bouton).
create or replace function public.note_reminder_call(p_rental_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r record;
begin
  select id, agency_id, numero into v_r from public.rentals where id = p_rental_id;
  if v_r.id is null or not public.can_access_rental(v_r.id) then
    raise exception 'rental_not_found';
  end if;
  if exists (select 1 from public.agency_audit_log l where l.agency_id = v_r.agency_id and l.action = 'rental_reminder_call'
      and l.target_label = coalesce(nullif(v_r.numero, ''), v_r.id::text) and l.actor_id = auth.uid() and l.created_at > now() - interval '5 minutes') then
    return;
  end if;
  perform public.audit_event(v_r.agency_id, 'rental_reminder_call', coalesce(nullif(v_r.numero, ''), v_r.id::text), null);
end;
$$;
revoke all on function public.note_reminder_call(uuid) from public, anon;
grant execute on function public.note_reminder_call(uuid) to authenticated;

create or replace function public.rental_history_authors(p_rental_id uuid)
returns table (action text, at timestamptz, first_name text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_agency uuid;
  v_numero text;
begin
  select agency_id, numero into v_agency, v_numero from public.rentals where id = p_rental_id;
  if v_agency is null or not public.is_agency_member(v_agency) then
    return;
  end if;
  return query
    select l.action, l.created_at,
           nullif(split_part(btrim(coalesce(l.actor_name, '')), ' ', 1), '')
      from public.agency_audit_log l
     where l.agency_id = v_agency
       and l.target_label in (v_numero, p_rental_id::text)
       and l.action in ('rental_created', 'contract_signed', 'rental_started', 'payment_recorded', 'rental_returned',
                        'rental_completed', 'rental_cancelled', 'rental_start_advanced', 'rental_price_changed', 'rental_departure_cancelled',
                        'rental_reminder_call')
     order by l.created_at;
end;
$$;
