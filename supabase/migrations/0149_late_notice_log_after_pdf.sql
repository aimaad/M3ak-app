-- M3ak — mise en demeure : le journal ne dit « établie » qu'une fois le PDF réellement enregistré (correction de la 0146).
--   * issue_late_notice n'écrit plus rien dans le journal ;
--   * log_late_notice(location, mise en demeure) écrit « mise en demeure établie » seulement si le PDF de CETTE mise en demeure est enregistré, une seule fois.

-- Prépare une mise en demeure : crée (ou reprend, si son PDF n'a pas pu être déposé) le numéro et renvoie les faits. Rien n'est écrit dans le journal ici (voir log_late_notice).
create or replace function public.issue_late_notice(p_rental_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r record;
  v_n public.late_notices%rowtype;
  v_reviewed boolean;
  v_over jsonb;
  v_count int;
begin
  select id, agency_id, numero into v_r from public.rentals where id = p_rental_id;
  if v_r.id is null or auth.uid() is null or not public.can_access_rental(v_r.id) then raise exception 'rental_not_found'; end if;
  if coalesce(public.agency_role_of(v_r.agency_id)::text, '') <> 'owner' or not public.can_see_amounts(v_r.agency_id) then raise exception 'notice_not_allowed'; end if;

  select (s.notice_reviewed_at is not null) into v_reviewed from public.agency_late_settings s where s.agency_id = v_r.agency_id;
  v_reviewed := coalesce(v_reviewed, false);
  v_over := public.rental_late_overview(v_r.id);
  if v_over ->> 'display_status' <> 'en_retard' then raise exception 'rental_not_late'; end if;

  -- Reprise : ma dernière mise en demeure, des 30 dernières minutes, dont le PDF n'est pas enregistré.
  select * into v_n from public.late_notices n
   where n.rental_id = v_r.id and n.issued_by = auth.uid() and n.issued_at > now() - interval '30 minutes'
     and not exists (select 1 from public.rental_documents d where d.kind = 'notice' and d.ref_id = n.id)
   order by n.issued_at desc limit 1;
  if v_n.id is not null then
    update public.late_notices set reviewed = v_reviewed where id = v_n.id returning * into v_n;
  else
    select count(*) + 1 into v_count from public.late_notices where rental_id = v_r.id;
    insert into public.late_notices (agency_id, rental_id, numero, reviewed, issued_by)
    values (v_r.agency_id, v_r.id, 'MED-' || coalesce(nullif(v_r.numero, ''), left(v_r.id::text, 8)) || '-' || v_count, v_reviewed, auth.uid())
    returning * into v_n;
  end if;
  return jsonb_build_object('notice_id', v_n.id, 'numero', v_n.numero, 'issued_at', v_n.issued_at, 'reviewed', v_n.reviewed, 'overview', v_over);
end;
$$;
revoke all on function public.issue_late_notice(uuid) from public, anon;
grant execute on function public.issue_late_notice(uuid) to authenticated;

create or replace function public.log_late_notice(p_rental_id uuid, p_notice_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r record;
  v_n public.late_notices%rowtype;
begin
  select id, agency_id, numero into v_r from public.rentals where id = p_rental_id;
  if v_r.id is null or auth.uid() is null or not public.can_access_rental(v_r.id)
     or coalesce(public.agency_role_of(v_r.agency_id)::text, '') <> 'owner' or not public.can_see_amounts(v_r.agency_id) then raise exception 'notice_not_allowed'; end if;
  select * into v_n from public.late_notices where id = p_notice_id and rental_id = v_r.id and issued_by = auth.uid();
  if v_n.id is null then raise exception 'document_ref_invalid'; end if;
  if not exists (select 1 from public.rental_documents d where d.kind = 'notice' and d.ref_id = v_n.id) then raise exception 'document_missing'; end if;
  if exists (select 1 from public.agency_audit_log l where l.agency_id = v_r.agency_id and l.action = 'rental_late_notice' and l.details ->> 'notice' = v_n.numero) then return; end if;
  perform public.audit_event(v_r.agency_id, 'rental_late_notice', coalesce(nullif(v_r.numero, ''), v_r.id::text), jsonb_build_object('notice', v_n.numero));
end;
$$;
revoke all on function public.log_late_notice(uuid, uuid) from public, anon;
grant execute on function public.log_late_notice(uuid, uuid) to authenticated;
