-- Chat : « tous les dommages de toutes les voitures ».
-- Avant : l'outil vehicle_damages exigeait une voiture ; sans voiture il ne renvoyait rien et le chat répondait « aucun dommage ».
-- Maintenant : sans voiture, il liste les derniers dommages enregistrés (inspections départ/retour déjà sauvegardées) de toute la
-- flotte de l'agence, avec la voiture, la zone, la gravité, la date, la location et le client. Lecture seule : rien n'est recalculé.
create or replace function public.chat_tool_vehicle_damages(p_vehicle text default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(jsonb_agg(row_to_json(t) order by t.found_at desc), '[]'::jsonb)
  from (
    select d.id as damage_id, trim(v.marque || ' ' || v.modele) as vehicle, v.immatriculation as plate,
           d.zone::text as zone, d.type::text as damage_type, d.gravite::text as severity, d.description,
           d.statut as review_status, d.nouveau as new_since_departure, d.cout_valide as validated_cost, d.cout_estime as estimated_cost,
           i.type::text as inspection_type, i.date_inspection as found_at, i.id as inspection_id,
           r.id as rental_id, r.numero as rental_number, c.nom_complet as customer, c.telephone as phone,
           r.date_debut_prevue as rental_start, r.date_fin_prevue as rental_end
    from public.damages d
    join public.inspections i on i.id = d.inspection_id
    join public.vehicles v on v.id = i.vehicle_id
    join public.rentals r on r.id = i.rental_id
    join public.customers c on c.id = r.customer_id
    where (
        public.chat_clean(p_vehicle) is null
        or v.immatriculation ilike '%' || public.chat_clean(p_vehicle) || '%'
        or (v.marque || ' ' || v.modele) ilike '%' || public.chat_clean(p_vehicle) || '%'
      )
      and coalesce(d.statut, 'propose') <> 'rejete'
    order by i.date_inspection desc
    limit 40
  ) t;
$$;

revoke all on function public.chat_tool_vehicle_damages(text) from public, anon;
grant execute on function public.chat_tool_vehicle_damages(text) to authenticated;
