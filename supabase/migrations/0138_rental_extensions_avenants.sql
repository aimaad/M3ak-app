-- M3ak — prolongation d'une location, avenants, et documents PDF d'une location.
--
-- Règles :
--   * le PRIX de la prolongation est calculé par le serveur (mêmes tarifs que la location, accessoires par jour compris) ; personne ne le saisit ;
--   * le montant n'est montré qu'à qui a le droit de voir les montants (vue avenants_v, colonne montant_en_plus fermée) ;
--   * « Client présent » : le client signe sur le téléphone, la nouvelle date s'applique tout de suite ;
--   * « Client à distance » : l'employé confirme l'accord du client, la nouvelle date s'applique tout de suite, l'accord est daté et signé de son nom
--     dans l'historique ; le client signera l'avenant au retour : la clôture de la location est refusée tant qu'il n'a pas signé ;
--   * chaque avenant garde l'auteur (created_by), l'heure serveur, l'ancienne et la nouvelle date de retour ;
--   * rental_documents : PDF d'une location (avenant, reçu de paiement, reçu de caution), scellés à la première ouverture comme le contrat.

-- ---------------------------------------------------------------- avenants
create table if not exists public.avenants (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies (id) on delete cascade,
  rental_id uuid not null references public.rentals (id) on delete cascade,
  numero int not null,
  ancien_retour timestamptz not null,
  nouveau_retour timestamptz not null,
  jours_en_plus int not null,
  montant_en_plus numeric(10, 2) not null default 0,
  mode text not null check (mode in ('present', 'distance')),
  paiement text not null default 'au_retour' check (paiement in ('maintenant', 'au_retour')),
  statut text not null check (statut in ('signe', 'accord_distance', 'signe_au_retour')),
  client_signature_path text,
  signed_at timestamptz,
  signed_by uuid references auth.users (id),
  agreed_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  unique (rental_id, numero)
);
create index if not exists avenants_rental_idx on public.avenants (rental_id, numero);

alter table public.avenants enable row level security;
drop policy if exists "avenants_select_members" on public.avenants;
create policy "avenants_select_members" on public.avenants for select using (public.is_agency_member(agency_id) and public.can_access_rental(rental_id));

-- Écriture uniquement par les fonctions ci-dessous ; le montant n'est pas lisible directement.
revoke all on public.avenants from anon, authenticated;
grant select (id, agency_id, rental_id, numero, ancien_retour, nouveau_retour, jours_en_plus, mode, paiement, statut, client_signature_path,
              signed_at, signed_by, agreed_at, created_by, created_at) on public.avenants to authenticated;

create or replace view public.avenants_v with (security_barrier = true) as
select a.id, a.agency_id, a.rental_id, a.numero, a.ancien_retour, a.nouveau_retour, a.jours_en_plus,
       case when public.can_see_amounts(a.agency_id) then a.montant_en_plus else null end as montant_en_plus,
       public.can_see_amounts(a.agency_id) as amounts_visible,
       a.mode, a.paiement, a.statut, a.client_signature_path, a.signed_at, a.agreed_at, a.created_by, a.created_at,
       (select nullif(split_part(btrim(coalesce(m.nom_complet, '')), ' ', 1), '') from public.agency_members m
         where m.agency_id = a.agency_id and m.user_id = a.created_by) as created_by_first_name
  from public.avenants a
 where public.is_agency_member(a.agency_id) and public.can_access_rental(a.rental_id);
revoke all on public.avenants_v from anon;
grant select on public.avenants_v to authenticated;

-- ---------------------------------------------------------------- aperçu : disponibilité + prix, calculés par le serveur
create or replace function public.extension_preview(p_rental_id uuid, p_new_end timestamptz, p_for_client boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_r public.rentals%rowtype;
  v_base record;
  v_conflict record;
  v_perday numeric;
  v_acc_new numeric;
  v_new_total numeric;
  v_see boolean;
begin
  if auth.uid() is null or not public.can_access_rental(p_rental_id) then raise exception 'rental_not_found'; end if;
  select * into v_r from public.rentals where id = p_rental_id;
  if v_r.statut::text in ('terminee', 'annulee') then raise exception 'rental_not_extendable'; end if;
  if p_new_end is null or p_new_end <= v_r.date_fin_prevue then raise exception 'extension_not_after_end'; end if;
  -- « Mode client » : l'écran que l'on tend au client (il doit voir le prix avant de signer) demande les montants même si l'employé n'a pas ce droit.
  v_see := p_for_client or public.can_see_amounts(v_r.agency_id);

  select r.id, c.nom_complet as client, r.date_debut_prevue as debut into v_conflict
    from public.rentals r left join public.customers c on c.id = r.customer_id
   where r.vehicle_id = v_r.vehicle_id and r.id <> p_rental_id and r.statut::text in ('reservee', 'confirmee', 'en_cours')
     and tstzrange(r.date_debut_prevue, r.date_fin_prevue, '[)') && tstzrange(v_r.date_fin_prevue, p_new_end, '[)')
   order by r.date_debut_prevue limit 1;

  select * into v_base from public.rental_base_price(v_r.vehicle_id, v_r.date_debut_prevue, p_new_end);
  select coalesce(sum(quantity * unit_price), 0) into v_perday from public.rental_accessories where rental_id = p_rental_id;
  v_acc_new := round(v_perday * v_base.duree, 2);
  v_new_total := greatest(0, round(v_base.sous_total + coalesce(v_r.frais_supplementaires, 0) + v_acc_new - coalesce(v_r.remise_montant, 0), 2));

  return jsonb_build_object(
    'old_end', v_r.date_fin_prevue, 'new_end', p_new_end,
    'extra_days', v_base.duree - coalesce(v_r.duree_jours, v_base.duree),
    'free', v_conflict.id is null,
    'conflict_from', v_conflict.debut, 'conflict_client', v_conflict.client,
    'amounts_visible', v_see,
    'per_day', case when v_see then round(v_base.sous_total / greatest(v_base.duree, 1), 2) end,
    'days_price', case when v_see then round(v_base.sous_total - coalesce(v_r.sous_total, 0), 2) end,
    'options_price', case when v_see then round(v_acc_new - coalesce(v_r.accessoires_total, 0), 2) end,
    'options_per_day', case when v_see then v_perday end,
    'extra_total', case when v_see then round(v_new_total - coalesce(v_r.prix_total, 0), 2) end);
end;
$$;
revoke all on function public.extension_preview(uuid, timestamptz, boolean) from public, anon;
grant execute on function public.extension_preview(uuid, timestamptz, boolean) to authenticated;

-- L'avenant (PDF du client) doit porter le prix : celui qui vient de le créer peut le relire UNE fois, tant que le PDF n'est pas déposé.
create or replace function public.avenant_for_document(p_avenant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_a public.avenants%rowtype;
begin
  select * into v_a from public.avenants where id = p_avenant_id;
  if not found or auth.uid() is null or not public.can_access_rental(v_a.rental_id) then raise exception 'avenant_not_found'; end if;
  if not (public.can_see_amounts(v_a.agency_id)
          or (v_a.created_by = auth.uid() and not exists (select 1 from public.rental_documents d where d.kind = 'avenant' and d.ref_id = p_avenant_id))
          -- signé au retour : la personne qui a fait signer peut fabriquer la version signée, une fois
          or (v_a.statut = 'signe_au_retour' and v_a.signed_by = auth.uid()
              and not exists (select 1 from public.rental_documents d where d.kind = 'avenant' and d.ref_id = p_avenant_id and d.created_at >= v_a.signed_at))) then
    raise exception 'avenant_not_found';
  end if;
  return to_jsonb(v_a);
end;
$$;
revoke all on function public.avenant_for_document(uuid) from public, anon;
grant execute on function public.avenant_for_document(uuid) to authenticated;

-- ---------------------------------------------------------------- prolonger (crée l'avenant)
create or replace function public.extend_rental(p_rental_id uuid, p_new_end timestamptz, p_mode text, p_pay_when text, p_signature_path text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r public.rentals%rowtype;
  v_numero int;
  v_after public.rentals%rowtype;
  v_id uuid := gen_random_uuid();
begin
  if auth.uid() is null or not public.can_access_rental(p_rental_id) then raise exception 'rental_not_found'; end if;
  select * into v_r from public.rentals where id = p_rental_id for update;
  if v_r.statut::text not in ('en_attente_confirmation', 'reservee', 'confirmee', 'en_cours') then raise exception 'rental_not_extendable'; end if;
  if p_new_end is null or p_new_end <= v_r.date_fin_prevue then raise exception 'extension_not_after_end'; end if;
  if p_new_end > v_r.date_fin_prevue + interval '90 days' then raise exception 'extension_too_long'; end if;
  if p_mode not in ('present', 'distance') then raise exception 'extension_mode_invalid'; end if;
  if p_pay_when not in ('maintenant', 'au_retour') then raise exception 'extension_pay_invalid'; end if;
  if p_mode = 'present' and nullif(btrim(coalesce(p_signature_path, '')), '') is null then raise exception 'extension_signature_required'; end if;
  if p_signature_path is not null and p_signature_path not like v_r.agency_id::text || '/%' then raise exception 'storage_path_invalid'; end if;

  select coalesce(max(numero), 0) + 1 into v_numero from public.avenants where rental_id = p_rental_id;
  begin
    -- Les dates changent : le serveur recalcule durée, accessoires et prix (déclencheurs existants).
    perform set_config('m3ak.system', '1', true);
    update public.rentals set date_fin_prevue = p_new_end where id = p_rental_id;
    perform set_config('m3ak.system', '0', true);
  exception when exclusion_violation then
    perform set_config('m3ak.system', '0', true);
    raise exception 'extend_conflict';
  end;
  select * into v_after from public.rentals where id = p_rental_id;

  insert into public.avenants (id, agency_id, rental_id, numero, ancien_retour, nouveau_retour, jours_en_plus, montant_en_plus, mode, paiement, statut,
                               client_signature_path, signed_at, signed_by, created_by)
  values (v_id, v_r.agency_id, p_rental_id, v_numero, v_r.date_fin_prevue, p_new_end,
          coalesce(v_after.duree_jours, 0) - coalesce(v_r.duree_jours, 0), round(coalesce(v_after.prix_total, 0) - coalesce(v_r.prix_total, 0), 2),
          p_mode, p_pay_when, case when p_mode = 'present' then 'signe' else 'accord_distance' end,
          case when p_mode = 'present' then p_signature_path end, case when p_mode = 'present' then now() end,
          case when p_mode = 'present' then auth.uid() end, auth.uid());

  perform public.audit_event(v_r.agency_id, 'avenant_created', p_rental_id::text, jsonb_build_object(
    'numero', v_numero, 'mode', p_mode, 'old_end', v_r.date_fin_prevue, 'new_end', p_new_end, 'paiement', p_pay_when));
  return jsonb_build_object('avenant_id', v_id, 'numero', v_numero);
end;
$$;
revoke all on function public.extend_rental(uuid, timestamptz, text, text, text) from public, anon;
grant execute on function public.extend_rental(uuid, timestamptz, text, text, text) to authenticated;

-- ---------------------------------------------------------------- signature au retour (accord à distance)
create or replace function public.sign_avenant_at_return(p_avenant_id uuid, p_signature_path text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_a public.avenants%rowtype;
begin
  select * into v_a from public.avenants where id = p_avenant_id;
  if not found or auth.uid() is null or not public.can_access_rental(v_a.rental_id) then raise exception 'avenant_not_found'; end if;
  if v_a.statut <> 'accord_distance' then raise exception 'avenant_not_awaiting_signature'; end if;
  if nullif(btrim(coalesce(p_signature_path, '')), '') is null or p_signature_path not like v_a.agency_id::text || '/%' then raise exception 'storage_path_invalid'; end if;
  update public.avenants set statut = 'signe_au_retour', client_signature_path = p_signature_path, signed_at = now(), signed_by = auth.uid() where id = p_avenant_id;
  perform public.audit_event(v_a.agency_id, 'avenant_signed', v_a.rental_id::text, jsonb_build_object('numero', v_a.numero));
end;
$$;
revoke all on function public.sign_avenant_at_return(uuid, text) from public, anon;
grant execute on function public.sign_avenant_at_return(uuid, text) to authenticated;

-- ---------------------------------------------------------------- clôture : les avenants « à distance » doivent être signés
create or replace function public.rentals_inspection_gate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason text;
begin
  if auth.uid() is null then return NEW; end if;     -- tâches du système
  if NEW.statut::text = 'en_cours' and OLD.statut::text is distinct from 'en_cours' then
    v_reason := public.inspection_gate(NEW.id, 'depart');
    if v_reason is not null then raise exception 'departure_inspection_required: %', v_reason; end if;
  elsif NEW.statut::text = 'terminee' and OLD.statut::text is distinct from 'terminee' then
    v_reason := public.inspection_gate(NEW.id, 'retour');
    if v_reason is not null then raise exception 'return_inspection_required: %', v_reason; end if;
    if exists (select 1 from public.avenants where rental_id = NEW.id and statut = 'accord_distance') then raise exception 'avenant_signature_required'; end if;
  end if;
  return NEW;
end;
$$;

-- ---------------------------------------------------------------- documents PDF d'une location
create table if not exists public.rental_documents (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies (id) on delete cascade,
  rental_id uuid not null references public.rentals (id) on delete cascade,
  kind text not null check (kind in ('avenant', 'receipt_payment', 'receipt_deposit')),
  ref_id uuid not null,
  pdf_path text not null,
  pdf_sha256 text,
  -- Un avenant signé au retour a une 2e version (avec la signature) ; la 1re reste dans l'historique, jamais supprimée.
  version int not null default 1,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  unique (kind, ref_id, version)
);
create index if not exists rental_documents_rental_idx on public.rental_documents (rental_id, created_at);
alter table public.rental_documents enable row level security;
drop policy if exists "rental_documents_select_members" on public.rental_documents;
create policy "rental_documents_select_members" on public.rental_documents for select using (public.is_agency_member(agency_id) and public.can_access_rental(rental_id));
revoke all on public.rental_documents from anon, authenticated;
grant select (id, agency_id, rental_id, kind, ref_id, version, created_by, created_at) on public.rental_documents to authenticated;

-- La location et la ligne sont de la même agence (même règle que toutes les tables d'agence, voir 0104).
drop trigger if exists zzz_agency_match_rental_id on public.avenants;
create trigger zzz_agency_match_rental_id before insert or update of agency_id, rental_id on public.avenants
  for each row execute function public.enforce_agency_matches_parent('rentals', 'rental_id', 'id');
drop trigger if exists zzz_agency_match_rental_id on public.rental_documents;
create trigger zzz_agency_match_rental_id before insert or update of agency_id, rental_id on public.rental_documents
  for each row execute function public.enforce_agency_matches_parent('rentals', 'rental_id', 'id');

-- Une fois scellé (empreinte posée), le chemin et l'empreinte ne changent plus.
create or replace function public.rental_documents_seal_guard()
returns trigger
language plpgsql
as $$
begin
  if OLD.pdf_sha256 is not null and (NEW.pdf_sha256 is distinct from OLD.pdf_sha256 or NEW.pdf_path is distinct from OLD.pdf_path) then
    raise exception 'document_sealed';
  end if;
  return NEW;
end;
$$;
revoke all on function public.rental_documents_seal_guard() from public, anon, authenticated;
drop trigger if exists trg_rental_documents_seal_guard on public.rental_documents;
create trigger trg_rental_documents_seal_guard before update on public.rental_documents for each row execute function public.rental_documents_seal_guard();

-- Enregistre le PDF déposé dans le stockage (le chemin doit être <agence>/<location>/...).
-- p_supersede = true : nouvelle version signée d'un avenant (seulement une fois l'avenant signé au retour, une seule fois) ;
-- sinon l'appel est répété sans effet si le document existe déjà.
create or replace function public.register_rental_document(p_rental_id uuid, p_kind text, p_ref_id uuid, p_path text, p_supersede boolean default false)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_agency uuid;
  v_ok boolean;
  v_id uuid;
  v_last record;
  v_av public.avenants%rowtype;
begin
  select agency_id into v_agency from public.rentals where id = p_rental_id;
  if v_agency is null or auth.uid() is null or not public.can_access_rental(p_rental_id) then raise exception 'rental_not_found'; end if;
  if p_path is null or p_path not like v_agency::text || '/' || p_rental_id::text || '/%' then raise exception 'storage_path_invalid'; end if;
  v_ok := case p_kind
    when 'avenant' then exists (select 1 from public.avenants where id = p_ref_id and rental_id = p_rental_id)
    when 'receipt_payment' then exists (select 1 from public.payments where id = p_ref_id and rental_id = p_rental_id)
    when 'receipt_deposit' then exists (select 1 from public.deposits where id = p_ref_id and rental_id = p_rental_id)
    else false end;
  if not v_ok then raise exception 'document_ref_invalid'; end if;
  select id, version, created_at into v_last from public.rental_documents where kind = p_kind and ref_id = p_ref_id order by version desc limit 1;
  if p_supersede then
    if p_kind <> 'avenant' then raise exception 'document_ref_invalid'; end if;
    select * into v_av from public.avenants where id = p_ref_id;
    if v_av.statut <> 'signe_au_retour' then raise exception 'avenant_not_signed'; end if;
    if v_last.id is not null and v_last.created_at >= v_av.signed_at then raise exception 'document_already_superseded'; end if;
    insert into public.rental_documents (agency_id, rental_id, kind, ref_id, version, pdf_path, created_by)
    values (v_agency, p_rental_id, p_kind, p_ref_id, coalesce(v_last.version, 0) + 1, p_path, auth.uid()) returning id into v_id;
  elsif v_last.id is not null then
    v_id := v_last.id;
  else
    insert into public.rental_documents (agency_id, rental_id, kind, ref_id, pdf_path, created_by) values (v_agency, p_rental_id, p_kind, p_ref_id, p_path, auth.uid()) returning id into v_id;
  end if;
  return v_id;
end;
$$;
revoke all on function public.register_rental_document(uuid, text, uuid, text, boolean) from public, anon;
grant execute on function public.register_rental_document(uuid, text, uuid, text, boolean) to authenticated;

-- Stockage privé : ajout seul (pas de modification ni de suppression), dossier <agence>/<location>/.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rental-documents', 'rental-documents', false, 26214400, array['application/pdf'])
on conflict (id) do nothing;
drop policy if exists "rental_documents_storage_select" on storage.objects;
create policy "rental_documents_storage_select" on storage.objects for select
  using (bucket_id = 'rental-documents' and public.is_agency_member(((storage.foldername(name))[1])::uuid) and public.can_access_rental(((storage.foldername(name))[2])::uuid));
drop policy if exists "rental_documents_storage_insert" on storage.objects;
create policy "rental_documents_storage_insert" on storage.objects for insert
  with check (bucket_id = 'rental-documents' and public.is_agency_member(((storage.foldername(name))[1])::uuid) and public.can_access_rental(((storage.foldername(name))[2])::uuid));

-- Le journal d'une location donne aussi les événements d'avenant.
create or replace function public.rental_history_authors(p_rental_id uuid)
returns table (action text, at timestamptz, first_name text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_agency uuid;
  v_numero text;
begin
  select agency_id, numero into v_agency, v_numero from public.rentals where id = p_rental_id;
  if v_agency is null or not public.is_agency_member(v_agency) then
    return;
  end if;
  return query
    select l.action, l.created_at,
           nullif(split_part(btrim(coalesce(l.actor_name, '')), ' ', 1), '')
      from public.agency_audit_log l
     where l.agency_id = v_agency
       and l.target_label in (v_numero, p_rental_id::text)
       and l.action in ('rental_created', 'contract_signed', 'rental_started', 'payment_recorded', 'rental_returned',
                        'rental_completed', 'rental_cancelled', 'rental_start_advanced', 'rental_price_changed')
     order by l.created_at;
end;
$$;
