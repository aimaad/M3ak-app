-- M3ak — l'étape « photos des roues » est supprimée de l'inspection : les roues (jantes et pneus) sont visibles sur les photos du tour de la voiture, et l'IA les
-- contrôle en même temps que la carrosserie. La colonne inspect_wheels est conservée (jamais lue par l'application) mais n'est plus jamais active ; il faut
-- toujours au moins une partie active parmi carrosserie et intérieur.
update public.agency_departure_policies set inspect_body = true where not (inspect_body or inspect_interior);  -- une agence qui n'avait gardé QUE les roues retrouve la carrosserie
update public.agency_departure_policies set inspect_wheels = false where inspect_wheels;
alter table public.agency_departure_policies alter column inspect_wheels set default false;
alter table public.agency_departure_policies drop constraint if exists agency_departure_policies_one_stage;
alter table public.agency_departure_policies add constraint agency_departure_policies_one_stage check (inspect_body or inspect_interior);

create or replace function public.get_departure_policy(p_agency_id uuid)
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
    v_policy.inspect_body := true;
    v_policy.inspect_wheels := false;
    v_policy.inspect_interior := true;
  end if;
  return v_policy;
end;
$function$;
