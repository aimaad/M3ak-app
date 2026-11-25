-- M3ak — refonte du parcours « Nouvelle réservation » : montants réservés au responsable, libellés, mode de caution.
--
--  * Un compte EMPLOYÉ ne peut ni saisir ni modifier une remise, des frais supplémentaires ni leurs libellés : l'écran
--    ne les montre pas, et le serveur le refuse aussi (appel direct à l'API compris). Propriétaire et responsable : libres.
--    Les jobs et le service interne (sans utilisateur connecté) ne sont pas concernés.
--  * `remise_libelle` et `frais_libelle` : le motif de la remise ou des frais (« Client fidèle », « Siège bébé »…).
--  * `caution_mode` : la caution est prise par carte ou en espèces (carte par défaut). Pas encore lu par le parcours guidé.

alter table public.rentals
  add column if not exists remise_libelle text,
  add column if not exists frais_libelle text,
  add column if not exists caution_mode text not null default 'carte';

do $$ begin
  alter table public.rentals add constraint rentals_caution_mode_check check (caution_mode in ('carte', 'especes'));
exception when duplicate_object then null; end $$;

create or replace function public.guard_rental_employee_pricing()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role public.agency_role;
begin
  if auth.uid() is null then return NEW; end if;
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
  end if;
  return NEW;
end;
$$;

drop trigger if exists trg_rentals_employee_pricing_guard on public.rentals;
create trigger trg_rentals_employee_pricing_guard
  before insert or update on public.rentals
  for each row execute function public.guard_rental_employee_pricing();
