-- M3ak — clôture AVANT la date prévue : l'employé choisit de garder la date et le prix prévus, ou d'utiliser la date actuelle et de recalculer le prix.
--
-- `end_rental_now(rental)` ramène la fin de la location à MAINTENANT. Le prix est alors recalculé par le serveur (déclencheur compute_rental_price,
-- même barème que pour une réservation : tarifs dégressifs, frais, remise, accessoires). Autorisé à tout membre de l'agence (c'est la décision de l'employé
-- au comptoir) ; le contrat signé n'est PAS modifié : il garde les dates et le prix signés. Refusé si la location n'est pas en cours ou si elle n'est pas
-- réellement en avance. Le calcul reste côté serveur : l'application n'envoie jamais de montant.

create or replace function public.end_rental_now(p_rental_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rental record;
begin
  select id, agency_id, statut, date_debut_prevue, date_fin_prevue into v_rental from public.rentals where id = p_rental_id;
  if v_rental is null or public.agency_role_of(v_rental.agency_id) is null then
    raise exception 'rental_not_found';
  end if;
  if v_rental.statut::text <> 'en_cours' then
    raise exception 'rental_not_in_progress';
  end if;
  if now() >= v_rental.date_fin_prevue then
    raise exception 'rental_not_early';
  end if;
  -- Jamais avant le début de la location (le barème exige une période valide).
  if now() <= v_rental.date_debut_prevue then
    raise exception 'rental_not_started';
  end if;
  perform set_config('m3ak.system', '1', true);
  update public.rentals set date_fin_prevue = now() where id = p_rental_id;
  perform set_config('m3ak.system', '', true);
end;
$$;

revoke all on function public.end_rental_now(uuid) from public, anon;
grant execute on function public.end_rental_now(uuid) to authenticated;
