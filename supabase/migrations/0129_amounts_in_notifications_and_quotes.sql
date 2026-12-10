-- M3ak — les montants ne sortent plus par les notifications ni par la citation de prolongation pour qui n'a pas le droit de les voir (suite de 0126-0128).
--
--  * notify_agency : une notification est écrite par destinataire ; pour un destinataire qui ne voit pas les montants, les clés d'argent sont retirées des paramètres
--    (le texte « sans montant » est choisi par l'app et par send-push quand `amount` est absent). L'envoi push relit ces mêmes paramètres : aucun montant ne part.
--  * late_extension_quote : réservée à qui voit les montants (avant : propriétaire et responsable).

create or replace function public.notify_agency(p_agency_id uuid, p_kind text, p_category text, p_severity text, p_params jsonb, p_branch_ids uuid[] default null, p_audience text default 'all', p_link_type text default null, p_link_id uuid default null, p_dedupe text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_branches uuid[] := coalesce(array_remove(p_branch_ids, null), '{}');
  v_branch_id uuid := case when cardinality(array_remove(p_branch_ids, null)) > 0 then (array_remove(p_branch_ids, null))[1] else null end;
  v_branch_nom text;
  v_params jsonb := coalesce(p_params, '{}'::jsonb);
  c_money_keys constant text[] := array['amount', 'due', 'retained', 'delta', 'balance', 'total', 'price', 'fee'];
begin
  begin
    -- Le nom de la filiale n'est mentionné que si l'agence en a.
    if v_branch_id is not null then
      select nom into v_branch_nom from public.branches where id = v_branch_id and agency_id = p_agency_id;
      if v_branch_nom is not null then
        v_params := v_params || jsonb_build_object('branch', v_branch_nom);
      end if;
    end if;

    insert into public.notifications (agency_id, recipient_id, branch_id, kind, category, severity, params, link_type, link_id, dedupe_key)
    select p_agency_id, m.user_id, v_branch_id, p_kind, p_category, p_severity,
           case when public.user_can_see_amounts(m.user_id, p_agency_id) then v_params else v_params - c_money_keys end,
           p_link_type, p_link_id, p_dedupe
    from public.agency_members m
    left join public.notification_preferences pr on pr.user_id = m.user_id and pr.agency_id = m.agency_id
    where m.agency_id = p_agency_id
      and public.agency_has_access(p_agency_id)
      and m.user_id is distinct from auth.uid()
      and (p_audience = 'all' or m.role in ('owner', 'manager'))
      and (m.role = 'owner' or m.branch_id is null or m.branch_id = any (v_branches))
      and coalesce(pr.enabled, true)
      and not (p_category = any (coalesce(pr.muted_categories, '{}')))
    on conflict (recipient_id, dedupe_key) where dedupe_key is not null do nothing;
  exception when others then
    raise warning 'notify_agency: échec ignoré (%)', sqlerrm;
  end;
end;
$$;
revoke all on function public.notify_agency(uuid, text, text, text, jsonb, uuid[], text, text, uuid, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.late_extension_quote(p_rental_id uuid)
 RETURNS TABLE(real_return timestamp with time zone, minutes integer, new_end timestamp with time zone, price_before numeric, price_after numeric, amount numeric, prorata boolean, daily numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.rentals%rowtype;
  s public.agency_inspection_settings%rowtype;
  v_ret timestamptz;
  v_mins int;
  v_old record;
  v_new record;
  v_acc numeric;
  v_before numeric;
  v_after numeric;
  v_daily numeric;
begin
  select * into r from public.rentals where id = p_rental_id;
  if not found then return; end if;
  if auth.uid() is not null and not public.can_see_amounts(r.agency_id) then return; end if;   -- seulement qui voit les montants de CETTE agence (propriétaire, responsable/employé si autorisés)
  select * into s from public.agency_inspection_settings where agency_id = r.agency_id;
  if not found or s.late_mode <> 'extend' then return; end if;
  select coalesce((select started_at from public.inspections where rental_id = r.id and type::text = 'retour' and version = 2 order by created_at desc limit 1), r.date_retour_reel, now()) into v_ret;
  v_mins := floor(extract(epoch from (v_ret - r.date_fin_prevue)) / 60);
  if v_mins <= s.late_tolerance_minutes then return; end if;
  select * into v_old from public.rental_base_price(r.vehicle_id, r.date_debut_prevue, r.date_fin_prevue);
  select * into v_new from public.rental_base_price(r.vehicle_id, r.date_debut_prevue, v_ret);
  v_acc := coalesce((select sum(quantity * unit_price) from public.rental_accessories where rental_id = r.id), 0);   -- par jour
  v_before := greatest(0, round(v_old.sous_total + v_old.duree * v_acc + coalesce(r.frais_supplementaires, 0) - coalesce(r.remise_montant, 0), 2));
  v_daily := round(v_old.sous_total / v_old.duree + v_acc, 2);
  if s.late_extension_prorata then
    v_after := v_before + round(v_daily * v_mins / 1440.0, 2);
  else
    v_after := greatest(0, round(v_new.sous_total + v_new.duree * v_acc + coalesce(r.frais_supplementaires, 0) - coalesce(r.remise_montant, 0), 2));
  end if;
  return query select v_ret, v_mins, v_ret, v_before, v_after, greatest(0, v_after - v_before), s.late_extension_prorata, v_daily;
end;
$function$;
revoke all on function public.late_extension_quote(uuid) from public, anon;
grant execute on function public.late_extension_quote(uuid) to authenticated;
