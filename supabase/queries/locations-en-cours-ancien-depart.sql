-- Locations EN COURS parties avec l'ANCIENNE inspection de départ (ou sans inspection) : elles gardent l'ancien parcours de retour.
-- À lancer dans l'éditeur SQL de Supabase (lecture seule).

-- 1) Le nombre total
select count(*) as locations_en_cours_ancien_depart
from public.rentals r
where r.statut::text = 'en_cours'
  and not exists (select 1 from public.inspections i where i.rental_id = r.id and i.type::text in ('depart', 'reference') and i.version = 2);

-- 2) Le détail par entreprise
select a.nom as entreprise, count(*) as locations_en_cours_ancien_depart
from public.rentals r
join public.agencies a on a.id = r.agency_id
where r.statut::text = 'en_cours'
  and not exists (select 1 from public.inspections i where i.rental_id = r.id and i.type::text in ('depart', 'reference') and i.version = 2)
group by a.nom
order by count(*) desc;

-- 3) Pour comparaison : toutes les locations en cours
select count(*) as locations_en_cours_total from public.rentals where statut::text = 'en_cours';
