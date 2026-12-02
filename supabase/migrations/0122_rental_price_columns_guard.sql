-- M3ak — audit de sécurité : un compte EMPLOYÉ pouvait, par un appel direct à l'API (hors de l'application), écrire lui-même le prix d'une location
-- (prix_total, sous_total, prix_jour_applique, duree_jours) ou son total d'accessoires, alors que l'écran ne les montre pas et que la remise / les frais
-- lui sont déjà interdits (0087). Le déclencheur de prix ne recalculait que si les dates, les frais, la remise ou les accessoires changeaient : une écriture
-- directe du prix passait donc sans être recalculée. Exemple prouvé : « update rentals set prix_total = 1 » réussissait pour un employé.
--
-- Règles ajoutées (employé seulement ; propriétaire, responsable, système et déclencheurs internes ne sont pas concernés) :
--   * les colonnes de prix ne changent QUE par recalcul du serveur (dates modifiées) : toute autre modification directe est refusée ;
--   * le total des accessoires n'est modifiable que par le serveur (déclencheur des accessoires), jamais par une écriture directe.

create or replace function public.guard_rental_employee_pricing()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.agency_role;
begin
  if auth.uid() is null or coalesce(current_setting('m3ak.system', true), '') = '1' then return NEW; end if;
  v_role := public.agency_role_of(NEW.agency_id);
  if v_role is distinct from 'employee' then return NEW; end if;
  if TG_OP = 'INSERT' then
    if coalesce(NEW.remise_montant, 0) <> 0 or coalesce(NEW.frais_supplementaires, 0) <> 0
       or nullif(btrim(coalesce(NEW.remise_libelle, '')), '') is not null
       or nullif(btrim(coalesce(NEW.frais_libelle, '')), '') is not null then
      raise exception 'rental_pricing_manager_only';
    end if;
  elsif NEW.remise_montant is distinct from OLD.remise_montant
     or NEW.frais_supplementaires is distinct from OLD.frais_supplementaires
     or NEW.remise_libelle is distinct from OLD.remise_libelle
     or NEW.frais_libelle is distinct from OLD.frais_libelle then
    raise exception 'rental_pricing_manager_only';
  elsif (NEW.prix_total is distinct from OLD.prix_total or NEW.sous_total is distinct from OLD.sous_total
         or NEW.prix_jour_applique is distinct from OLD.prix_jour_applique or NEW.duree_jours is distinct from OLD.duree_jours)
        and NEW.date_debut_prevue is not distinct from OLD.date_debut_prevue
        and NEW.date_fin_prevue is not distinct from OLD.date_fin_prevue
        and NEW.accessoires_total is not distinct from OLD.accessoires_total then
    -- Le prix a changé alors qu'aucune donnée de calcul n'a changé : écriture directe.
    raise exception 'rental_pricing_manager_only';
  elsif NEW.accessoires_total is distinct from OLD.accessoires_total and pg_trigger_depth() <= 1 then
    -- Hors déclencheur (écriture directe du total des accessoires).
    raise exception 'rental_pricing_manager_only';
  end if;
  return NEW;
end;
$$;
