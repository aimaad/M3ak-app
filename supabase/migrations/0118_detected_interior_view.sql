-- M3AK — vue de l'INTÉRIEUR reconnue par l'IA sur la photo (tableau de bord, sièges avant, sièges arrière, coffre).
-- Comme pour les côtés de la voiture (detected_face), c'est la vue RECONNUE qui compte pour savoir ce qui est pris, pas celle que l'employé visait.
alter table public.inspection_v2_photos add column if not exists detected_interior text;
alter table public.inspection_v2_photos drop constraint if exists inspection_v2_photos_detected_interior_check;
alter table public.inspection_v2_photos add constraint inspection_v2_photos_detected_interior_check
  check (detected_interior is null or detected_interior in ('tableau_de_bord', 'siege_avant_gauche', 'banquette_arriere', 'coffre_interieur'));
