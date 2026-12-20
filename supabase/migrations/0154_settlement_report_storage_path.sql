-- M3ak — rapport de retour : l'envoi échouait avec « invalid input syntax for type uuid: "settlements" ».
-- Cause : la règle des fichiers lit le 2e dossier du chemin comme un identifiant (contrat) ; le rapport était rangé dans « agence/settlements/… ».
-- Correction : le rapport est rangé dans « agence/<id de la location>/… » et la règle accepte l'id d'une location (même contrôle d'accès que la location).

create or replace function public.can_access_storage_object(bucket text, object_name text)
returns boolean
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  owner_id uuid := (storage.foldername(object_name))[2]::uuid;
begin
  if bucket in ('vehicle-documents', 'vehicle-photos') then
    return public.can_access_vehicle(owner_id);
  elsif bucket = 'maintenance-documents' then
    return coalesce((
      select public.can_access_vehicle(mi.vehicle_id)
      from public.maintenance_items mi where mi.id = owner_id
    ), false);
  elsif bucket = 'contract-pdfs' then
    return coalesce((
      select public.can_access_rental(c.rental_id)
      from public.contracts c where c.id = owner_id
    ), false) or coalesce((
      -- Rapport de retour : le 2e dossier est l'id de la location (agence/location/rapport-….pdf).
      select public.can_access_rental(r.id)
      from public.rentals r where r.id = owner_id
    ), false);
  elsif bucket = 'inspection-photos' then
    return public.can_access_inspection(owner_id);
  end if;
  return false;
end;
$$;
