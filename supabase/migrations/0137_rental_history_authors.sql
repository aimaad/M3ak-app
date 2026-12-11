-- M3ak — qui a fait quoi, visible dans l'historique de la fiche location.
--
-- Le journal agency_audit_log enregistre déjà l'auteur (actor_id, actor_name, posé par le serveur) pour la réservation,
-- la signature, le départ, les paiements, la clôture, l'annulation, l'avance du départ, le changement de prix et les
-- changements de dates. On n'ajoute donc PAS de nouvelle colonne : on ajoute seulement l'événement manquant « voiture
-- rendue » et une fonction qui donne, à tout membre de l'agence, le PRÉNOM de l'auteur de chaque événement d'une location
-- (jamais les montants ni les détails du journal, qui restent réservés au propriétaire).

create or replace function public.audit_inspections()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  vehicle_label text;
  rental_number text;
begin
  select marque || ' ' || modele into vehicle_label from public.vehicles where id = NEW.vehicle_id;
  if TG_OP = 'INSERT' then
    perform public.audit_event(NEW.agency_id, 'inspection_created', vehicle_label, jsonb_build_object('type', NEW.type));
  elsif OLD.statut is distinct from NEW.statut and NEW.statut in ('terminee', 'validee') then
    perform public.audit_event(NEW.agency_id, 'inspection_completed', vehicle_label, jsonb_build_object('type', NEW.type));
    if NEW.type = 'retour' then
      select numero into rental_number from public.rentals where id = NEW.rental_id;
      perform public.audit_event(NEW.agency_id, 'rental_returned', rental_number, null);
    end if;
  end if;
  return NEW;
end;
$$;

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
                        'rental_completed', 'rental_cancelled', 'rental_start_advanced', 'rental_price_changed',
                        'rental_dates_changed')
     order by l.created_at;
end;
$$;
revoke all on function public.rental_history_authors(uuid) from public, anon;
grant execute on function public.rental_history_authors(uuid) to authenticated;
