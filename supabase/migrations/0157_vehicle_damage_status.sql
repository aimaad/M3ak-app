-- Historique des dommages d'une voiture : « payé par le locataire » et « réparé » (date + note + qui l'a enregistré).
-- Étape 1 : colonnes seulement (la page lit déjà ces valeurs). Aucun montant ici : le montant retenu reste dans le décompte de la caution
-- (réservé au propriétaire), pour ne jamais exposer un montant aux employés. L'enregistrement se fera par une fonction réservée aux
-- responsables (étape suivante).
alter table public.vehicle_damages
  add column if not exists paid_by_renter boolean not null default false,
  add column if not exists paid_at timestamptz,
  add column if not exists paid_recorded_by uuid references auth.users (id),
  add column if not exists paid_note text,
  add column if not exists repaired_at timestamptz,
  add column if not exists repaired_by uuid references auth.users (id),
  add column if not exists repair_note text;

create index if not exists vehicle_damages_vehicle_state_idx on public.vehicle_damages (vehicle_id, statut, paid_by_renter);
