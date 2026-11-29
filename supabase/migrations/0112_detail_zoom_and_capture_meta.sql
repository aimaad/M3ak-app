-- M3AK — gros plans « zoom » facultatifs de la prise de photos en direct, et métadonnées de prise de vue.
--  * angle « detail_zoom » : gros plan libre (micro-rayure, impact, jante abîmée) pris en plus du tour, kind = 'closeup'.
--  * capture_meta : netteté et luminosité mesurées sur le téléphone, et forcedCapture = vrai si la personne a forcé la prise malgré les contrôles.
--    Information de contexte seulement : le contrôle de la photo reste fait par le serveur.
alter table public.inspection_v2_photos drop constraint if exists inspection_v2_photos_angle_check;
alter table public.inspection_v2_photos add constraint inspection_v2_photos_angle_check check (angle in (
  'avant', 'avant_droit', 'lateral_droit', 'arriere_droit', 'arriere', 'arriere_gauche', 'lateral_gauche', 'avant_gauche',
  'jante_avant_droit', 'jante_avant_gauche', 'jante_arriere_droit', 'jante_arriere_gauche',
  'tableau_de_bord', 'siege_avant_gauche', 'banquette_arriere', 'coffre_interieur', 'autre', 'detail_zoom'));

alter table public.inspection_v2_photos add column if not exists capture_meta jsonb;
alter table public.inspection_v2_photos drop constraint if exists inspection_v2_photos_capture_meta_check;
alter table public.inspection_v2_photos add constraint inspection_v2_photos_capture_meta_check
  check (capture_meta is null or (jsonb_typeof(capture_meta) = 'object' and pg_column_size(capture_meta) <= 1024));
