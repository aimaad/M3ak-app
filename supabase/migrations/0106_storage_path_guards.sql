-- M3ak — les chemins de fichiers que le SERVEUR lit avec le rôle service doivent être ceux de l'agence concernée.
--
-- Trouvé en relisant les fonctions serveur : plusieurs fonctions (contract-link, validate-photo, inspect-vehicle, analyze-inspection, nettoyage des vocaux du chat) lisent ou
-- effacent un fichier avec le rôle service, à partir d'un chemin ÉCRIT PAR L'UTILISATEUR dans une ligne qui lui appartient (contrats.pdf_path, messages.audio_path ; les photos sont contrôlées côté fonction).
-- Un chemin pointant vers le dossier d'une autre agence (ou d'un autre utilisateur) aurait donc été lu / analysé / effacé avec les droits du serveur
-- (il faut connaître le chemin exact, qui contient des identifiants impossibles à deviner, mais ce n'est pas une protection acceptable).
-- Règle : le chemin doit commencer par <agence>/<entité>/ (ou <utilisateur>/ pour les vocaux), sans « .. ». Contrôle à l'écriture ; les lignes existantes ne sont pas touchées.

create or replace function public.enforce_storage_path()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_path text := to_jsonb(NEW) ->> TG_ARGV[0];
  v_prefix text := '';
  i int;
begin
  if v_path is null or v_path = '' then return NEW; end if;
  for i in 1 .. TG_NARGS - 1 loop
    if (to_jsonb(NEW) ->> TG_ARGV[i]) is null then raise exception 'storage_path_invalid'; end if;
    v_prefix := v_prefix || (to_jsonb(NEW) ->> TG_ARGV[i]) || '/';
  end loop;
  if left(v_path, length(v_prefix)) <> v_prefix or v_path like '%..%' or length(v_path) <= length(v_prefix) then
    raise exception 'storage_path_invalid';
  end if;
  return NEW;
end;
$$;
revoke all on function public.enforce_storage_path() from public, anon, authenticated;
grant execute on function public.enforce_storage_path() to service_role;

-- Contrats : <agence>/<contrat>/fichier.pdf (le chemin scellé par le serveur suit la même règle)
drop trigger if exists zzz_path_pdf_path on public.contracts;
create trigger zzz_path_pdf_path before insert or update of pdf_path on public.contracts for each row execute function public.enforce_storage_path('pdf_path', 'agency_id', 'id');
drop trigger if exists zzz_path_pdf_sealed_path on public.contracts;
create trigger zzz_path_pdf_sealed_path before insert or update of pdf_sealed_path on public.contracts for each row execute function public.enforce_storage_path('pdf_sealed_path', 'agency_id', 'id');
-- Rapport de retour : <agence>/…
drop trigger if exists zzz_path_report_path on public.deposit_settlements;
create trigger zzz_path_report_path before insert or update of report_path on public.deposit_settlements for each row execute function public.enforce_storage_path('report_path', 'agency_id');
-- Photos d'inspection (`url`) : le contrôle est fait par les fonctions serveur qui les lisent (validate-photo, inspect-vehicle, analyze-inspection : chemin sous <agence>/ obligatoire,
-- bucket d'inspection seulement). Pas de déclencheur ici : l'ancienne application et les jeux d'essai écrivent des chemins libres, et ce n'est pas la base qui lit ces fichiers.
-- Vocaux du chat : <utilisateur>/fichier
drop trigger if exists zzz_path_audio_path on public.chat_convo_messages;
create trigger zzz_path_audio_path before insert or update of audio_path on public.chat_convo_messages for each row execute function public.enforce_storage_path('audio_path', 'user_id');
