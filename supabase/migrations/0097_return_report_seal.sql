-- M3ak — rapport de retour envoyé au client (PDF) : son chemin et son empreinte SHA-256 sont enregistrés CÔTÉ SERVEUR.
--
-- * `set_settlement_report(retenue, chemin)` : le propriétaire ou le responsable enregistre le fichier produit sur son téléphone (tant qu'il n'est pas scellé) ;
-- * la fonction serveur `settlement-report-link` relit le fichier, calcule son SHA-256 et le scelle ; ensuite le chemin et l'empreinte ne changent plus ;
-- * une retenue VALIDÉE ne change plus, sauf ces trois champs du rapport (pour pouvoir sceller le PDF après la validation).
-- Aucune donnée existante n'est modifiée.
alter table public.deposit_settlements
  add column if not exists report_path text,
  add column if not exists report_sha256 text check (report_sha256 is null or report_sha256 ~ '^[0-9a-f]{64}$'),
  add column if not exists report_sealed_at timestamptz;

create or replace function public.settlement_lock()
returns trigger
language plpgsql
as $$
declare
  v_validated timestamptz;
begin
  if TG_TABLE_NAME = 'deposit_settlements' then
    if TG_OP = 'DELETE' then
      if OLD.validated_at is not null then raise exception 'settlement_validated'; end if;
      return OLD;
    end if;
    if OLD.report_sha256 is not null and (NEW.report_sha256 is distinct from OLD.report_sha256 or NEW.report_path is distinct from OLD.report_path or NEW.report_sealed_at is distinct from OLD.report_sealed_at) then
      raise exception 'report_seal_immutable';
    end if;
    if NEW.report_sha256 is not null and OLD.report_sha256 is null then NEW.report_sealed_at := now(); end if;
    if OLD.validated_at is not null
       and (to_jsonb(NEW) - 'report_path' - 'report_sha256' - 'report_sealed_at') is distinct from (to_jsonb(OLD) - 'report_path' - 'report_sha256' - 'report_sealed_at') then
      raise exception 'settlement_validated';
    end if;
    return NEW;
  end if;
  select validated_at into v_validated from public.deposit_settlements where id = case when TG_OP = 'DELETE' then OLD.settlement_id else NEW.settlement_id end;
  if v_validated is not null then raise exception 'settlement_validated'; end if;
  return case when TG_OP = 'DELETE' then OLD else NEW end;
end;
$$;

create or replace function public.set_settlement_report(p_settlement_id uuid, p_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_s public.deposit_settlements%rowtype;
begin
  select * into v_s from public.deposit_settlements where id = p_settlement_id;
  if not found then raise exception 'settlement_not_found'; end if;
  if not public.is_agency_manager(v_s.agency_id) then raise exception 'not_allowed'; end if;
  if v_s.report_sha256 is not null then raise exception 'report_seal_immutable'; end if;
  if length(coalesce(p_path, '')) < 3 or split_part(p_path, '/', 1) <> v_s.agency_id::text then raise exception 'report_path_invalid'; end if;
  update public.deposit_settlements set report_path = p_path where id = p_settlement_id;
end;
$$;
revoke all on function public.set_settlement_report(uuid, text) from public, anon;
grant execute on function public.set_settlement_report(uuid, text) to authenticated;
