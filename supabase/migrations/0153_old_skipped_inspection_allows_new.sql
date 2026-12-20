-- M3ak — une ancienne inspection (version 1) simplement « passée » ne bloque plus le démarrage d'une vraie inspection (version 2) de la même location.
-- Une inspection réellement faite, ou déjà en version 2, continue de bloquer : une seule inspection par location et par type.

create or replace function public.inspection_v2_stamp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lat double precision;
  v_lon double precision;
begin
  if TG_OP = 'INSERT' then
    if NEW.version = 2 then
      -- Une seule inspection par location et par type (départ ou retour) : l'ancienne app, qui cherche « l'inspection de la location »,
      -- ne doit jamais en trouver deux.
      if NEW.rental_id is not null and exists (
        select 1 from public.inspections i
         where i.rental_id = NEW.rental_id
           and not (i.version = 1 and coalesce(i.skipped, false))   -- une ancienne inspection seulement « passée » n'est pas une vraie inspection
           and (i.type = NEW.type or (i.type::text in ('depart', 'reference') and NEW.type::text in ('depart', 'reference')))) then
        raise exception 'inspection_already_exists';
      end if;
      NEW.etat := coalesce(NEW.etat, 'brouillon');
      NEW.started_at := now();                       -- l'heure vient du serveur, jamais du téléphone
      NEW.employee_id := coalesce(auth.uid(), NEW.employee_id);
      if NEW.device_started_at is not null and abs(extract(epoch from (NEW.device_started_at - now()))) > 600 then
        NEW.quality := NEW.quality || jsonb_build_object('clock_skew_seconds', round(extract(epoch from (NEW.device_started_at - now()))));
      end if;
      select latitude, longitude into v_lat, v_lon from public.agencies where id = NEW.agency_id;
      if NEW.latitude is not null and NEW.longitude is not null and v_lat is not null and v_lon is not null
         and public.haversine_m(NEW.latitude, NEW.longitude, v_lat, v_lon) > 2000 then
        NEW.quality := NEW.quality || jsonb_build_object('far_from_agency_m', round(public.haversine_m(NEW.latitude, NEW.longitude, v_lat, v_lon)));
      end if;
    end if;
    return NEW;
  end if;

  if OLD.version = 2 then
    if OLD.etat = 'signee' then
      raise exception 'inspection_signed_immutable';
    end if;
    if NEW.version is distinct from OLD.version or NEW.started_at is distinct from OLD.started_at or NEW.agency_id is distinct from OLD.agency_id
       or NEW.rental_id is distinct from OLD.rental_id or NEW.vehicle_id is distinct from OLD.vehicle_id or NEW.type is distinct from OLD.type then
      raise exception 'inspection_core_immutable';
    end if;
    if NEW.etat = 'analysee' and OLD.etat <> 'analysee' then NEW.finished_at := now(); end if;
    if NEW.etat = 'signee' then NEW.signed_at := now(); end if;
  end if;
  return NEW;
end;
$$;
