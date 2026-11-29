-- M3AK — kilométrage, carburant et propreté lus par l'IA sur la photo du tableau de bord, dès le contrôle de la photo.
-- Ils servent à PRÉREMPLIR le formulaire de l'employé (qui vérifie et corrige) : ils ne remplacent jamais ce que l'employé a saisi.
alter table public.inspection_v2_photos add column if not exists read_odometer integer;
alter table public.inspection_v2_photos add column if not exists read_fuel_eighths smallint;
alter table public.inspection_v2_photos add column if not exists read_cleanliness text;
alter table public.inspection_v2_photos drop constraint if exists inspection_v2_photos_read_values_check;
alter table public.inspection_v2_photos add constraint inspection_v2_photos_read_values_check
  check ((read_odometer is null or read_odometer between 0 and 2000000) and (read_fuel_eighths is null or read_fuel_eighths between 0 and 8)
    and (read_cleanliness is null or read_cleanliness in ('propre', 'sale', 'tres_sale')));
