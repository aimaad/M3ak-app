-- M3AK — position GPS de l'inspection : réglable par le propriétaire.
-- Par défaut (comme avant) : l'app demande la position du téléphone au début d'une inspection et l'enregistre comme preuve du lieu.
-- Le propriétaire peut désactiver cette collecte (vie privée) : l'app ne demande alors plus l'autorisation de localisation.
alter table public.agency_departure_policies add column if not exists capture_gps boolean not null default true;

CREATE OR REPLACE FUNCTION public.get_departure_policy(p_agency_id uuid)
 RETURNS agency_departure_policies
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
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
    v_policy.employees_can_validate_retenue := true;
    v_policy.capture_gps := true;
  end if;
  return v_policy;
end;
$function$;
