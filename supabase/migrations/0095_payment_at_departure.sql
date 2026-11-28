-- M3ak — règle de l'agence : que faut-il encaisser au moment du départ ?
--   'acompte' (défaut, comme avant) : l'acompte prévu à la réservation, s'il n'est pas déjà encaissé ;
--   'total'                         : la totalité du solde.
-- C'est ce montant UNIQUE que voit l'employé autorisé à encaisser (« À encaisser maintenant »), sans aucun détail.
-- Aucune donnée existante n'est modifiée : les agences existantes reçoivent 'acompte'.
alter table public.agency_departure_policies
  add column if not exists payment_at_departure text not null default 'acompte' check (payment_at_departure in ('acompte', 'total'));

create or replace function public.get_departure_policy(p_agency_id uuid)
returns public.agency_departure_policies
language plpgsql
stable
set search_path = public
as $$
declare
  v_policy public.agency_departure_policies;
begin
  select * into v_policy from public.agency_departure_policies where agency_id = p_agency_id;
  if v_policy.agency_id is null then
    v_policy.agency_id := p_agency_id;
    v_policy.block_departure := false;
    v_policy.require_customer_id_document := true;
    v_policy.require_driver_licence := true;
    v_policy.require_licence_valid_until_end := true;
    v_policy.require_manual_confirmation := true;
    v_policy.confirmation_role := 'employee';
    v_policy.max_additional_drivers := 3;
    v_policy.require_id_at_rental := false;
    v_policy.require_licence_at_customer := true;
    v_policy.allow_skip_inspection := true;
    v_policy.allow_decline_ai := true;
    v_policy.inspection_depart_mode := 'obligatoire';
    v_policy.inspection_retour_mode := 'obligatoire';
    v_policy.employees_can_collect := false;
    v_policy.payment_at_departure := 'acompte';
  end if;
  return v_policy;
end;
$$;

