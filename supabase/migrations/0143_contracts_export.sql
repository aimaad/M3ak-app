-- M3ak — export des contrats (Rapports) : un ZIP des PDF DÉJÀ stockés (contrats signés, avenants, reçus), jamais régénérés.
--   * contracts_export_list(agence, du, au, genres) : la liste des fichiers à mettre dans le ZIP (et du sommaire). Lue côté serveur, avec les droits de l'appelant :
--       - réservée à qui voit les montants (le propriétaire, toujours ; gérant / employé selon les réglages de l'agence) : ces PDF contiennent des montants ;
--       - période de 3 mois au plus ;
--       - une location est retenue si sa période chevauche la période choisie (même règle que les chiffres de l'accueil : rental_in_period, 0142) ;
--       - chaque location doit être accessible à l'appelant (filiale) ; un contrat signé sans PDF stocké est listé avec « manquant » au lieu de bloquer l'export.
--   * log_contracts_export(...) : note l'export dans l'historique de l'agence (qui, quand, quelle période), après l'avoir contrôlé une seconde fois.
--   * bucket privé « contract-exports » : le ZIP y est déposé par la fonction serveur (rôle service) ; aucune lecture directe par l'app, seulement un lien signé d'1 heure.
--   Le sommaire n'a aucun montant.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('contract-exports', 'contract-exports', false, 157286400, array['application/zip'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
-- Aucune politique sur storage.objects pour ce bucket : seuls le rôle service (fonction serveur) et les liens signés qu'il crée y accèdent.

create or replace function public.contracts_export_list(p_agency_id uuid, p_from timestamptz, p_to timestamptz, p_kinds text[] default array['contracts'])
returns table(
  kind text, contract_numero text, rental_numero text, customer_name text, plate text,
  depart timestamptz, retour timestamptz, rental_status text, contract_status text,
  file_name text, bucket text, pdf_path text, pdf_sha256 text, missing boolean,
  rental_id uuid, ref_id uuid)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_kinds text[] := coalesce(p_kinds, array['contracts']);
begin
  if auth.uid() is null or p_agency_id is null or not public.is_agency_member(p_agency_id) or not public.can_see_amounts(p_agency_id) then
    raise exception 'export_forbidden';
  end if;
  if p_from is null or p_to is null or p_to <= p_from then raise exception 'range_invalid'; end if;
  if p_to > p_from + interval '3 months' then raise exception 'range_too_long'; end if;
  if cardinality(v_kinds) = 0 or not (v_kinds <@ array['contracts', 'avenants', 'receipts']) then raise exception 'kinds_invalid'; end if;

  return query
  with picked as (
    select r.id, r.numero::text as numero, r.customer_id, r.vehicle_id, r.statut::text as statut,
      coalesce(r.date_depart_reel, r.date_debut_prevue) as depart,
      coalesce(r.date_retour_reel, r.date_fin_prevue) as retour
    from public.rentals r
    where r.agency_id = p_agency_id
      and public.can_access_rental(r.id)
      and public.rental_in_period(r.statut::text, r.date_debut_prevue, r.date_fin_prevue, r.date_depart_reel, r.date_retour_reel, p_from, p_to)
  ),
  latest as (
    select distinct on (c.rental_id) c.rental_id, c.numero::text as numero
    from public.contracts c where c.agency_id = p_agency_id and c.statut::text <> 'annule'
    order by c.rental_id, c.created_at desc
  )
  -- contrats signés (signé, en cours, clôturé) : le PDF scellé s'il existe
  select 'contract'::text, c.numero::text, p.numero, cu.nom_complet::text, v.immatriculation::text, p.depart, p.retour, p.statut, c.statut::text,
    'contrats/' || regexp_replace(coalesce(nullif(c.numero::text, ''), c.id::text), '[^A-Za-z0-9_.-]', '_', 'g') || '.pdf',
    'contract-pdfs'::text, coalesce(c.pdf_sealed_path, c.pdf_path), c.pdf_sha256,
    coalesce(c.pdf_sealed_path, c.pdf_path) is null, p.id, c.id
  from picked p
  join public.contracts c on c.rental_id = p.id and c.agency_id = p_agency_id and c.statut::text in ('signe', 'en_cours', 'cloture')
  left join public.customers cu on cu.id = p.customer_id
  left join public.vehicles v on v.id = p.vehicle_id
  where 'contracts' = any (v_kinds)
  union all
  -- avenants (toutes les versions : la 1re reste dans l'historique) et reçus de la location
  select case d.kind when 'avenant' then 'avenant' when 'receipt_payment' then 'receipt_payment' else 'receipt_deposit' end,
    l.numero, p.numero, cu.nom_complet::text, v.immatriculation::text, p.depart, p.retour, p.statut, null::text,
    case d.kind
      when 'avenant' then 'avenants/' || regexp_replace(coalesce(nullif(l.numero, ''), nullif(p.numero, ''), p.id::text), '[^A-Za-z0-9_.-]', '_', 'g') || '_avenant_v' || d.version || '_' || left(d.ref_id::text, 8) || '.pdf'
      when 'receipt_payment' then 'recus/' || regexp_replace(coalesce(nullif(p.numero, ''), p.id::text), '[^A-Za-z0-9_.-]', '_', 'g') || '_paiement_' || left(d.ref_id::text, 8) || '.pdf'
      else 'recus/' || regexp_replace(coalesce(nullif(p.numero, ''), p.id::text), '[^A-Za-z0-9_.-]', '_', 'g') || '_caution_' || left(d.ref_id::text, 8) || '.pdf' end,
    'rental-documents'::text, d.pdf_path, d.pdf_sha256, d.pdf_path is null, p.id, d.ref_id
  from picked p
  join public.rental_documents d on d.rental_id = p.id and d.agency_id = p_agency_id
  left join latest l on l.rental_id = p.id
  left join public.customers cu on cu.id = p.customer_id
  left join public.vehicles v on v.id = p.vehicle_id
  where (d.kind = 'avenant' and 'avenants' = any (v_kinds)) or (d.kind in ('receipt_payment', 'receipt_deposit') and 'receipts' = any (v_kinds))
  order by 6, 3, 1;
end;
$$;
revoke all on function public.contracts_export_list(uuid, timestamptz, timestamptz, text[]) from public, anon;
grant execute on function public.contracts_export_list(uuid, timestamptz, timestamptz, text[]) to authenticated;

create or replace function public.log_contracts_export(p_agency_id uuid, p_from timestamptz, p_to timestamptz, p_kinds text[], p_files integer, p_missing integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or p_agency_id is null or not public.is_agency_member(p_agency_id) or not public.can_see_amounts(p_agency_id) then
    raise exception 'export_forbidden';
  end if;
  perform public.audit_event(p_agency_id, 'contract_exported', to_char(p_from, 'YYYY-MM-DD') || ' → ' || to_char(p_to - interval '1 second', 'YYYY-MM-DD'),
    jsonb_build_object('from', p_from, 'to', p_to, 'kinds', coalesce(p_kinds, array[]::text[]), 'files', greatest(0, coalesce(p_files, 0)), 'missing', greatest(0, coalesce(p_missing, 0))));
end;
$$;
revoke all on function public.log_contracts_export(uuid, timestamptz, timestamptz, text[], integer, integer) from public, anon;
grant execute on function public.log_contracts_export(uuid, timestamptz, timestamptz, text[], integer, integer) to authenticated;
