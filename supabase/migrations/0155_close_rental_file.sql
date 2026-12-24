-- M3ak — clôture DÉFINITIVE d'un dossier de location.
--
-- Avant : une location « terminée » restait « à clôturer » selon trois règles floues (retenue validée, caution « bloquée », reste à payer). Une retenue PARTIELLE ne
-- sortait jamais de « à clôturer », rien n'indiquait si la caution avait vraiment été rendue au client, ni si le client avait payé de quoi couvrir les dégâts.
--
-- Maintenant, trois gestes explicites, faits par qui peut valider la retenue (propriétaire, responsable, et l'employé quand le réglage de l'agence l'autorise) :
--   1. confirm_deposit_refund : « la caution a été rendue au client » (mode : espèces, virement, libération de la carte) ;
--   2. confirm_due_collected  : « le client a payé le montant demandé pour couvrir les dégâts » (mode : espèces, carte, virement, chèque) ;
--   3. close_rental_file      : « je confirme la clôture » : le dossier est verrouillé, la location s'affiche « terminée ».
-- Rien n'est supprimé : tout est tracé (qui, quand, quel mode) et rien ne se modifie après la clôture.
-- Aucun montant n'est stocké ici : les montants restent dans la retenue (deposit_settlements) et les paiements.

create table if not exists public.rental_file_closure (
  rental_id uuid primary key references public.rentals (id) on delete cascade,
  agency_id uuid not null references public.agencies (id) on delete cascade,
  refunded_at timestamptz,
  refunded_by uuid references auth.users (id) on delete set null,
  refund_method text check (refund_method in ('especes', 'virement', 'carte')),
  due_collected_at timestamptz,
  due_collected_by uuid references auth.users (id) on delete set null,
  due_method text check (due_method in ('especes', 'carte', 'virement', 'cheque')),
  closed_at timestamptz,
  closed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.rental_file_closure enable row level security;
drop policy if exists "rental_file_closure_select" on public.rental_file_closure;
create policy "rental_file_closure_select" on public.rental_file_closure for select using (public.can_access_rental(rental_id));
drop trigger if exists zzz_agency_match_rental_id on public.rental_file_closure;
create trigger zzz_agency_match_rental_id before insert or update of agency_id, rental_id on public.rental_file_closure
  for each row execute function public.enforce_agency_matches_parent('rentals', 'rental_id', 'id');
revoke all on public.rental_file_closure from public, anon;
grant select on public.rental_file_closure to authenticated;

-- Les dossiers déjà « en règle » avec l'ancienne règle sont considérés comme clôturés (rien ne change pour eux).
insert into public.rental_file_closure (rental_id, agency_id, closed_at)
select r.id, r.agency_id, coalesce(r.updated_at, now())
from public.rentals r
where r.statut::text = 'terminee'
  and not (
    exists (select 1 from public.deposit_settlements s where s.rental_id = r.id and s.validated_at is null)
    or exists (select 1 from public.deposits d where d.rental_id = r.id and d.montant_bloque > 0 and d.statut::text in ('bloquee', 'partiellement_retenue'))
    or coalesce(r.prix_total, 0) - public.rental_paid_total(r.id) > 0)
on conflict (rental_id) do nothing;

-- Un dossier avec une caution, une retenue ou un reste à payer est « à clôturer » tant que la clôture n'a pas été confirmée.
create or replace function public.rental_closure_pending(p_rental_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case when not public.can_access_rental(r.id) then null
    else r.statut::text = 'terminee'
      and not exists (select 1 from public.rental_file_closure f where f.rental_id = r.id and f.closed_at is not null)
      -- sans retenue, sans caution encore en attente et déjà payé : rien à confirmer, la location est directement « terminée »
      and (exists (select 1 from public.deposit_settlements s where s.rental_id = r.id)
           or exists (select 1 from public.deposits d where d.rental_id = r.id and d.montant_bloque > 0 and d.statut::text in ('bloquee', 'partiellement_retenue'))
           or coalesce(r.prix_total, 0) - public.rental_paid_total(r.id) > 0) end
  from public.rentals r where r.id = p_rental_id;
$$;
revoke all on function public.rental_closure_pending(uuid) from public, anon;
grant execute on function public.rental_closure_pending(uuid) to authenticated;

-- Où en est le dossier : booléens pour tous, montants seulement pour qui voit les montants ou valide la retenue.
create or replace function public.rental_closure_state(p_rental_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_r public.rentals%rowtype;
  v_s public.deposit_settlements%rowtype;
  v_f public.rental_file_closure%rowtype;
  v_can boolean;
  v_see boolean;
  v_balance numeric;
  v_returned numeric;
  v_due numeric;
begin
  select * into v_r from public.rentals where id = p_rental_id;
  if not found or auth.uid() is null or not public.can_access_rental(p_rental_id) then raise exception 'rental_not_found'; end if;
  select * into v_s from public.deposit_settlements where rental_id = p_rental_id;
  select * into v_f from public.rental_file_closure where rental_id = p_rental_id;
  v_can := public.can_validate_settlement(v_r.agency_id);
  v_see := v_can or public.can_see_amounts(v_r.agency_id);
  v_balance := greatest(0, coalesce(v_r.prix_total, 0) - public.rental_paid_total(p_rental_id));
  v_returned := case when v_s.id is not null and v_s.validated_at is not null then coalesce(v_s.total_returned, 0) else 0 end;
  v_due := case when v_s.id is not null and v_s.validated_at is not null then coalesce(v_s.amount_due, 0) else 0 end;
  return jsonb_build_object(
    'rentalStatus', v_r.statut::text,
    'canAct', v_can,
    'hasSettlement', v_s.id is not null,
    'settlementValidated', v_s.id is not null and v_s.validated_at is not null,
    'refundNeeded', v_returned > 0,
    'refundedAt', v_f.refunded_at,
    'refundMethod', v_f.refund_method,
    'refundedBy', (select nullif(split_part(btrim(coalesce(m.nom_complet, '')), ' ', 1), '') from public.agency_members m where m.agency_id = v_r.agency_id and m.user_id = v_f.refunded_by limit 1),
    'dueNeeded', v_due > 0,
    'dueCollectedAt', v_f.due_collected_at,
    'dueMethod', v_f.due_method,
    'balanceOk', v_balance <= 0,
    'closedAt', v_f.closed_at,
    'closedBy', (select nullif(split_part(btrim(coalesce(m.nom_complet, '')), ' ', 1), '') from public.agency_members m where m.agency_id = v_r.agency_id and m.user_id = v_f.closed_by limit 1),
    'toReturn', case when v_see then v_returned end,
    'dueAmount', case when v_see then v_due end,
    'balance', case when v_see then v_balance end
  );
end;
$$;
revoke all on function public.rental_closure_state(uuid) from public, anon;
grant execute on function public.rental_closure_state(uuid) to authenticated;

-- 1. La caution a été rendue au client.
create or replace function public.confirm_deposit_refund(p_rental_id uuid, p_method text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r public.rentals%rowtype;
  v_s public.deposit_settlements%rowtype;
  v_f public.rental_file_closure%rowtype;
begin
  select * into v_r from public.rentals where id = p_rental_id for update;
  if not found or auth.uid() is null or not public.can_access_rental(p_rental_id) then raise exception 'rental_not_found'; end if;
  if not public.can_validate_settlement(v_r.agency_id) then raise exception 'not_allowed'; end if;
  if v_r.statut::text <> 'terminee' then raise exception 'rental_not_returned'; end if;
  if p_method is null or p_method not in ('especes', 'virement', 'carte') then raise exception 'invalid_method'; end if;
  select * into v_s from public.deposit_settlements where rental_id = p_rental_id;
  if not found or v_s.validated_at is null then raise exception 'settlement_not_validated'; end if;
  if coalesce(v_s.total_returned, 0) <= 0 then raise exception 'nothing_to_refund'; end if;
  select * into v_f from public.rental_file_closure where rental_id = p_rental_id;
  if found and v_f.closed_at is not null then raise exception 'file_already_closed'; end if;
  if found and v_f.refunded_at is not null then raise exception 'already_refunded'; end if;
  insert into public.rental_file_closure (rental_id, agency_id, refunded_at, refunded_by, refund_method)
    values (p_rental_id, v_r.agency_id, now(), auth.uid(), p_method)
  on conflict (rental_id) do update set refunded_at = now(), refunded_by = auth.uid(), refund_method = p_method;
  perform public.audit_event(v_r.agency_id, 'deposit_refunded', coalesce(nullif(v_r.numero, ''), p_rental_id::text), jsonb_build_object('method', p_method));
end;
$$;
revoke all on function public.confirm_deposit_refund(uuid, text) from public, anon;
grant execute on function public.confirm_deposit_refund(uuid, text) to authenticated;

-- 2. Le client a payé ce qu'on lui demandait pour couvrir les dégâts.
create or replace function public.confirm_due_collected(p_rental_id uuid, p_method text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r public.rentals%rowtype;
  v_s public.deposit_settlements%rowtype;
  v_f public.rental_file_closure%rowtype;
begin
  select * into v_r from public.rentals where id = p_rental_id for update;
  if not found or auth.uid() is null or not public.can_access_rental(p_rental_id) then raise exception 'rental_not_found'; end if;
  if not public.can_validate_settlement(v_r.agency_id) then raise exception 'not_allowed'; end if;
  if v_r.statut::text <> 'terminee' then raise exception 'rental_not_returned'; end if;
  if p_method is null or p_method not in ('especes', 'carte', 'virement', 'cheque') then raise exception 'invalid_method'; end if;
  select * into v_s from public.deposit_settlements where rental_id = p_rental_id;
  if not found or v_s.validated_at is null then raise exception 'settlement_not_validated'; end if;
  if coalesce(v_s.amount_due, 0) <= 0 then raise exception 'nothing_due'; end if;
  select * into v_f from public.rental_file_closure where rental_id = p_rental_id;
  if found and v_f.closed_at is not null then raise exception 'file_already_closed'; end if;
  if found and v_f.due_collected_at is not null then raise exception 'already_collected'; end if;
  perform set_config('m3ak.system', '1', true);
  update public.payments set statut = 'paye', methode = p_method::public.payment_method, date_paiement = now()
   where rental_id = p_rental_id and statut::text = 'en_attente';
  if not found then
    insert into public.payments (agency_id, rental_id, montant, methode, statut) values (v_r.agency_id, p_rental_id, v_s.amount_due, p_method::public.payment_method, 'paye');
  end if;
  perform set_config('m3ak.system', '', true);
  insert into public.rental_file_closure (rental_id, agency_id, due_collected_at, due_collected_by, due_method)
    values (p_rental_id, v_r.agency_id, now(), auth.uid(), p_method)
  on conflict (rental_id) do update set due_collected_at = now(), due_collected_by = auth.uid(), due_method = p_method;
  perform public.audit_event(v_r.agency_id, 'settlement_due_collected', coalesce(nullif(v_r.numero, ''), p_rental_id::text), jsonb_build_object('method', p_method));
end;
$$;
revoke all on function public.confirm_due_collected(uuid, text) from public, anon;
grant execute on function public.confirm_due_collected(uuid, text) to authenticated;

-- 3. Clôture définitive : tout doit être réglé ; ensuite plus rien ne bouge.
create or replace function public.close_rental_file(p_rental_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r public.rentals%rowtype;
  v_s public.deposit_settlements%rowtype;
  v_f public.rental_file_closure%rowtype;
begin
  select * into v_r from public.rentals where id = p_rental_id for update;
  if not found or auth.uid() is null or not public.can_access_rental(p_rental_id) then raise exception 'rental_not_found'; end if;
  if not public.can_validate_settlement(v_r.agency_id) then raise exception 'not_allowed'; end if;
  if v_r.statut::text <> 'terminee' then raise exception 'rental_not_returned'; end if;
  select * into v_f from public.rental_file_closure where rental_id = p_rental_id;
  if found and v_f.closed_at is not null then raise exception 'file_already_closed'; end if;
  select * into v_s from public.deposit_settlements where rental_id = p_rental_id;
  if found then
    if v_s.validated_at is null then raise exception 'settlement_not_validated'; end if;
    if coalesce(v_s.total_returned, 0) > 0 and v_f.refunded_at is null then raise exception 'refund_pending'; end if;
    if coalesce(v_s.amount_due, 0) > 0 and v_f.due_collected_at is null then raise exception 'due_pending'; end if;
  elsif exists (select 1 from public.deposits d where d.rental_id = p_rental_id and d.montant_bloque > 0 and d.statut::text = 'bloquee') then
    raise exception 'settlement_not_validated';
  end if;
  if coalesce(v_r.prix_total, 0) - public.rental_paid_total(p_rental_id) > 0 then raise exception 'balance_pending'; end if;
  insert into public.rental_file_closure (rental_id, agency_id, closed_at, closed_by)
    values (p_rental_id, v_r.agency_id, now(), auth.uid())
  on conflict (rental_id) do update set closed_at = now(), closed_by = auth.uid();
  perform public.audit_event(v_r.agency_id, 'rental_file_closed', coalesce(nullif(v_r.numero, ''), p_rental_id::text), '{}'::jsonb);
end;
$$;
revoke all on function public.close_rental_file(uuid) from public, anon;
grant execute on function public.close_rental_file(uuid) to authenticated;

-- Liste des locations : le motif « à clôturer » suit les nouvelles règles (retenue à valider, caution à rendre, paiement à encaisser, ou simple confirmation).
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
      when s.id is not null and coalesce(s.total_returned, 0) > 0 and f.refunded_at is null then 'caution'
      when (s.id is not null and coalesce(s.amount_due, 0) > 0 and f.due_collected_at is null) or coalesce(b.balance_due, 0) > 0 then 'paiement'
      else 'confirmation' end,
    case when b.amounts_visible and s.validated_at is null then s.total_retained end,
    cx.cancelled_at, cx.motif, cx.first_name,
    b.amounts_visible, count(*) over ()
  from base b
  left join public.customers c on c.id = b.customer_id
  left join public.vehicles_v v on v.id = b.vehicle_id
  left join lateral (select x.statut from public.contracts x where x.rental_id = b.id order by x.created_at desc limit 1) ct on true
  left join public.deposits_v d on d.rental_id = b.id
  left join public.deposit_settlements s on s.rental_id = b.id
  left join public.rental_file_closure f on f.rental_id = b.id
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
