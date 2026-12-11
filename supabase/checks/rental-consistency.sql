-- M3ak — VÉRIFICATION EN LECTURE SEULE d'une location (aucune ligne n'est modifiée).
-- À coller dans « SQL Editor » de Supabase. Changez le numéro ci-dessous, puis lancez : chaque ligne dit OK ou À VOIR.
-- Rien n'est corrigé automatiquement : le résultat sert à décider quoi faire.

with r as (select * from public.rentals where numero = 'RES-2026-00049')
select 'location trouvée' as controle, case when exists (select 1 from r) then 'OK' else 'À VOIR : numéro inconnu' end as resultat
union all
select 'statut / statut affiché', (select statut::text || ' / ' || coalesce((select display_status::text from public.rentals_v where id = r.id), '?') from r)
union all
select 'voiture : statut cohérent avec la location',
  (select case
     when r.statut = 'en_cours' and v.statut::text <> 'en_location' then 'À VOIR : location en cours mais voiture ' || v.statut::text
     when r.statut in ('terminee', 'annulee') and v.statut::text = 'en_location' and not exists (select 1 from public.rentals o where o.vehicle_id = v.id and o.statut = 'en_cours' and o.id <> r.id) then 'À VOIR : location finie mais voiture encore « en_location »'
     else 'OK (' || v.statut::text || ')' end
   from r join public.vehicles v on v.id = r.vehicle_id)
union all
select 'dates : départ réel / retour réel / retour prévu',
  (select coalesce(to_char(date_depart_reel, 'YYYY-MM-DD HH24:MI'), '—') || ' / ' || coalesce(to_char(date_retour_reel, 'YYYY-MM-DD HH24:MI'), '—') || ' / ' || to_char(date_fin_prevue, 'YYYY-MM-DD HH24:MI') from r)
union all
select 'dates : retour réel après le départ réel',
  (select case when date_retour_reel is not null and date_depart_reel is not null and date_retour_reel < date_depart_reel then 'À VOIR : retour avant départ' else 'OK' end from r)
union all
select 'contrat : un seul actif et signé si la location est partie',
  (select case
     when r.statut in ('en_cours', 'terminee') and not exists (select 1 from public.contracts c where c.rental_id = r.id and c.statut in ('signe', 'en_cours', 'cloture')) then 'À VOIR : location partie sans contrat signé'
     when (select count(*) from public.contracts c where c.rental_id = r.id and c.statut not in ('annule')) > 1 then 'À VOIR : plusieurs contrats actifs'
     else 'OK' end from r)
union all
select 'paiements : total encaissé / prix total',
  (select coalesce((select sum(montant) from public.payments p where p.rental_id = r.id and p.statut = 'paye'), 0)::text || ' / ' || r.prix_total::text from r)
union all
select 'paiements : aucun paiement négatif ou nul',
  (select case when exists (select 1 from public.payments p join r on r.id = p.rental_id where p.montant <= 0) then 'À VOIR : montant <= 0' else 'OK' end)
union all
select 'caution : une seule ligne, montants cohérents',
  (select case
     when (select count(*) from public.deposits d where d.rental_id = r.id) > 1 then 'À VOIR : plusieurs cautions'
     when exists (select 1 from public.deposits d where d.rental_id = r.id and d.montant_retenu + d.montant_restitue > d.montant_bloque) then 'À VOIR : retenu + restitué > bloqué'
     else 'OK' end from r)
union all
select 'inspections : départ présent si la location est partie',
  (select case when r.statut in ('en_cours', 'terminee') and not exists (select 1 from public.inspections i where i.rental_id = r.id and i.type = 'depart') then 'À VOIR : aucune inspection de départ' else 'OK' end from r)
union all
select 'inspections : retour présent si la location est terminée',
  (select case when r.statut = 'terminee' and not exists (select 1 from public.inspections i where i.rental_id = r.id and i.type = 'retour') then 'À VOIR : aucune inspection de retour' else 'OK' end from r)
union all
select 'avenants : aucun à signer si la location est terminée',
  (select case when r.statut = 'terminee' and exists (select 1 from public.avenants a where a.rental_id = r.id and a.statut = 'accord_distance') then 'À VOIR : avenant jamais signé' else 'OK' end from r)
union all
select 'chevauchement : aucune autre location active sur la même voiture aux mêmes dates',
  (select case when exists (select 1 from public.rentals o where o.vehicle_id = r.vehicle_id and o.id <> r.id and o.statut in ('reservee', 'confirmee', 'en_cours') and tstzrange(o.date_debut_prevue, o.date_fin_prevue, '[)') && tstzrange(r.date_debut_prevue, r.date_fin_prevue, '[)')) then 'À VOIR : chevauchement' else 'OK' end from r);
