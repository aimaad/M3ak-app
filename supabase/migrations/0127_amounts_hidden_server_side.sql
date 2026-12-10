-- M3ak — les montants ne sont plus lisibles dans les tables par quelqu'un qui n'a pas le droit de les voir (suite de 0126).
--
--  * Colonnes de montant de rentals / payments / deposits : droit de lecture (select) retiré au rôle `authenticated`, colonne par colonne.
--    L'app lit désormais les VUES rentals_v, payments_v, deposits_v : elles filtrent les lignes elles-mêmes (can_access_rental = mêmes règles que les tables,
--    branches comprises) et mettent les montants à NULL sauf si can_see_amounts(agence).
--  * Exception « à encaisser maintenant » : rentals_v.collect_now est renseigné si l'utilisateur voit les montants OU si c'est un employé et que l'agence
--    l'autorise à encaisser (le montant unique que l'agence fait payer au départ : acompte prévu ou solde).
--  * Lignes de retenue : visibles si can_see_amounts OU can_validate_settlement.
--  * Toute colonne ajoutée plus tard à ces tables n'est PAS lisible par défaut : il faut l'ajouter à la vue et au `grant select` (le test security-audit le vérifie).

-- ------------------------------------------------------------------ « à encaisser maintenant » (règle unique, réutilisable par les fonctions)
create or replace function public.amount_to_collect_now(p_agency_id uuid, p_total numeric, p_acompte_prevu numeric, p_acompte_paye numeric)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.can_see_amounts(p_agency_id)
      or (public.agency_role_of(p_agency_id) = 'employee' and coalesce((select p.employees_can_collect from public.agency_departure_policies p where p.agency_id = p_agency_id), false))
    then case
      when coalesce((select p.payment_at_departure from public.agency_departure_policies p where p.agency_id = p_agency_id), 'acompte') = 'total'
        then greatest(0, coalesce(p_total, 0) - coalesce(p_acompte_paye, 0))
      else least(greatest(0, coalesce(p_total, 0) - coalesce(p_acompte_paye, 0)), greatest(0, coalesce(p_acompte_prevu, 0) - coalesce(p_acompte_paye, 0)))
    end
    else null end;
$$;
revoke all on function public.amount_to_collect_now(uuid, numeric, numeric, numeric) from public, anon;
grant execute on function public.amount_to_collect_now(uuid, numeric, numeric, numeric) to authenticated, service_role;

-- ------------------------------------------------------------------ payé réel et dossier à clôturer (fonctions internes, non exposées)
-- `acompte_paye` n'est jamais tenu à jour par la base : le payé réel est la somme des paiements « payé » (au moins l'acompte déclaré).
-- Cette fonction n'est PAS exécutable par les utilisateurs (usage interne) ; rentals_v calcule le même total directement.
create or replace function public.rental_paid_total(p_rental_id uuid)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select greatest(
    coalesce((select sum(p.montant) from public.payments p where p.rental_id = p_rental_id and p.statut::text = 'paye'), 0),
    coalesce((select r.acompte_paye from public.rentals r where r.id = p_rental_id), 0));
$$;
revoke all on function public.rental_paid_total(uuid) from public, anon, authenticated;

-- Location terminée (retour fait) dont le dossier n'est pas clôturé : retenue non validée, OU caution non rendue, OU montant restant à encaisser.
create or replace function public.rental_closure_pending(p_rental_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case when not public.can_access_rental(r.id) then null else r.statut::text = 'terminee' and (
    exists (select 1 from public.deposit_settlements s where s.rental_id = r.id and s.validated_at is null)
    or exists (select 1 from public.deposits d where d.rental_id = r.id and d.montant_bloque > 0 and d.statut::text in ('bloquee', 'partiellement_retenue'))
    or coalesce(r.prix_total, 0) - public.rental_paid_total(r.id) > 0) end
  from public.rentals r where r.id = p_rental_id;
$$;
-- Appelée depuis rentals_v : les droits d'exécution d'une fonction utilisée dans une vue sont ceux de celui qui lit la vue. Elle ne renvoie qu'un statut, et seulement pour une location accessible.
revoke all on function public.rental_closure_pending(uuid) from public, anon;
grant execute on function public.rental_closure_pending(uuid) to authenticated;

-- ------------------------------------------------------------------ vues
create or replace view public.rentals_v with (security_barrier = true) as
select
  r.id, r.agency_id, r.numero, r.vehicle_id, r.customer_id, r.driver_id, r.branch_depart_id, r.branch_retour_id, r.lieu_depart, r.lieu_retour,
  r.statut, r.date_debut_prevue, r.date_fin_prevue, r.date_depart_reel, r.date_retour_reel, r.km_depart, r.km_retour, r.carburant_depart, r.carburant_retour,
  r.duree_jours, r.devise, r.statut_paiement, r.caution_mode, r.notes, r.reassign_reason, r.reassign_since, r.periode, r.created_by, r.created_at, r.updated_at,
  public.can_see_amounts(r.agency_id) as amounts_visible,
  case when public.can_see_amounts(r.agency_id) then r.prix_jour_applique end as prix_jour_applique,
  case when public.can_see_amounts(r.agency_id) then r.sous_total end as sous_total,
  case when public.can_see_amounts(r.agency_id) then r.accessoires_total end as accessoires_total,
  case when public.can_see_amounts(r.agency_id) then r.frais_supplementaires end as frais_supplementaires,
  case when public.can_see_amounts(r.agency_id) then r.remise_montant end as remise_montant,
  case when public.can_see_amounts(r.agency_id) then r.remise_libelle end as remise_libelle,
  case when public.can_see_amounts(r.agency_id) then r.frais_libelle end as frais_libelle,
  case when public.can_see_amounts(r.agency_id) then r.prix_total end as prix_total,
  case when public.can_see_amounts(r.agency_id) then r.acompte_prevu end as acompte_prevu,
  case when public.can_see_amounts(r.agency_id) then r.acompte_paye end as acompte_paye,
  case when public.can_see_amounts(r.agency_id) then r.caution_montant end as caution_montant,
  case when public.can_see_amounts(r.agency_id) then greatest(pt.paid, r.acompte_paye) end as paid_total,
  case when public.can_see_amounts(r.agency_id) then greatest(0, coalesce(r.prix_total, 0) - greatest(pt.paid, r.acompte_paye)) end as balance_due,
  public.amount_to_collect_now(r.agency_id, r.prix_total, r.acompte_prevu, greatest(pt.paid, r.acompte_paye)) as collect_now,
  public.rental_display_status(r.statut::text, r.date_debut_prevue, r.date_fin_prevue, r.date_depart_reel,
    public.rental_closure_pending(r.id), now()) as display_status
from public.rentals r
left join lateral (select coalesce(sum(p.montant), 0) as paid from public.payments p where p.rental_id = r.id and p.statut::text = 'paye') pt on true
where public.can_access_rental(r.id);

create or replace view public.payments_v with (security_barrier = true) as
select p.id, p.agency_id, p.rental_id, p.methode, p.statut, p.date_paiement, p.created_at,
  case when public.can_see_amounts(p.agency_id) then p.montant end as montant
from public.payments p
where public.can_access_rental(p.rental_id);

create or replace view public.deposits_v with (security_barrier = true) as
select d.id, d.rental_id, d.agency_id, d.statut, d.created_at, d.updated_at, d.received_at, d.received_by,
  case when public.can_see_amounts(d.agency_id) then d.montant_bloque end as montant_bloque,
  case when public.can_see_amounts(d.agency_id) then d.montant_retenu end as montant_retenu,
  case when public.can_see_amounts(d.agency_id) then d.montant_restitue end as montant_restitue
from public.deposits d
where public.can_access_rental(d.rental_id);

revoke all on public.rentals_v, public.payments_v, public.deposits_v from public, anon;
grant select on public.rentals_v, public.payments_v, public.deposits_v to authenticated;

-- ------------------------------------------------------------------ droits par colonne : plus de lecture des montants dans les tables
revoke select on public.rentals from authenticated;
grant select (id, agency_id, numero, vehicle_id, customer_id, driver_id, branch_depart_id, branch_retour_id, lieu_depart, lieu_retour, statut,
  date_debut_prevue, date_fin_prevue, date_depart_reel, date_retour_reel, km_depart, km_retour, carburant_depart, carburant_retour, duree_jours, devise,
  statut_paiement, caution_mode, notes, reassign_reason, reassign_since, periode, created_by, created_at, updated_at) on public.rentals to authenticated;

revoke select on public.payments from authenticated;
grant select (id, agency_id, rental_id, methode, statut, date_paiement, created_at) on public.payments to authenticated;

revoke select on public.deposits from authenticated;
grant select (id, rental_id, agency_id, statut, created_at, updated_at, received_at, received_by) on public.deposits to authenticated;

-- ------------------------------------------------------------------ lignes de retenue : visibles si on voit les montants OU si on peut valider la retenue
drop policy if exists "deposit_settlements_select" on public.deposit_settlements;
drop policy if exists "deposit_settlement_lines_select" on public.deposit_settlement_lines;
create policy "deposit_settlements_select" on public.deposit_settlements for select using (public.can_validate_settlement(agency_id) or public.can_see_amounts(agency_id));
create policy "deposit_settlement_lines_select" on public.deposit_settlement_lines for select using (public.can_validate_settlement(agency_id) or public.can_see_amounts(agency_id));
