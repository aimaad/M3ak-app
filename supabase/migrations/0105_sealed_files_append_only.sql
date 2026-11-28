-- M3ak — un fichier SCELLÉ ne peut plus être remplacé ni supprimé : contrat signé (PDF + annexes) et rapport de retour.
--
-- Constat de l'audit du stockage : dans le bucket `contract-pdfs`, un membre pouvait remplacer ou le propriétaire supprimer le PDF d'un contrat déjà scellé
-- (l'empreinte SHA-256 enregistrée par le serveur aurait trahi la modification, mais le fichier original serait perdu).
-- Désormais, dès que l'empreinte d'un fichier est enregistrée (contrat : `pdf_sha256` ; rapport de retour : `report_sha256`), le fichier est en « ajout seul » :
-- la modification et la suppression de CET objet sont refusées à tout le monde. Les brouillons (avant scellement) restent modifiables.

create or replace function public.storage_object_sealed(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.contracts c where c.pdf_sha256 is not null and (c.pdf_sealed_path = p_name or c.pdf_path = p_name))
      or exists (select 1 from public.deposit_settlements s where s.report_sha256 is not null and s.report_path = p_name);
$$;
revoke all on function public.storage_object_sealed(text) from public, anon;
grant execute on function public.storage_object_sealed(text) to authenticated, service_role;

drop policy if exists "contract_pdfs_update" on storage.objects;
create policy "contract_pdfs_update" on storage.objects for update
  using (bucket_id = 'contract-pdfs' and public.is_agency_member(((storage.foldername(name))[1])::uuid) and public.can_access_storage_object('contract-pdfs', name) and not public.storage_object_sealed(name))
  with check (bucket_id = 'contract-pdfs' and public.is_agency_member(((storage.foldername(name))[1])::uuid) and public.can_access_storage_object('contract-pdfs', name) and not public.storage_object_sealed(name));

drop policy if exists "contract_pdfs_delete" on storage.objects;
create policy "contract_pdfs_delete" on storage.objects for delete
  using (bucket_id = 'contract-pdfs' and public.is_agency_manager(((storage.foldername(name))[1])::uuid) and public.can_access_storage_object('contract-pdfs', name) and not public.storage_object_sealed(name));
