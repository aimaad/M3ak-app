// M3ak — envoi des notifications sur le téléphone (service Expo Push).
//
// Appelée par un Database Webhook (INSERT sur public.notifications), jamais par l'application.
// Sécurité : le webhook doit envoyer l'en-tête « x-webhook-secret » égal au secret PUSH_WEBHOOK_SECRET
// (sinon 401) ; les jetons des téléphones ne sont lus qu'avec le rôle service, côté serveur.
// Le texte est écrit dans la langue choisie par le destinataire (notification_preferences.locale).
//
// Secrets à définir : PUSH_WEBHOOK_SECRET (SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis par Supabase) ;
// pour la version web installée : VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY et, facultatif, VAPID_SUBJECT (adresse https ou mailto:).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { timingSafeEqualStrings } from '../_shared/membership-pick.ts';
import webpush from 'npm:web-push@3.6.7';
import { renderPush, type Locale } from './texts.ts';
import { buildWebPayload, isDeadSubscriptionStatus, vapidSubject } from './web-push-logic.ts';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

type NotificationRecord = {
  id: string;
  recipient_id: string;
  agency_id: string;
  kind: string;
  severity: string;
  params: Record<string, unknown>;
  link_type: string | null;
  link_id: string | null;
  pushed_at: string | null;
  dismissed_at: string | null;
};

Deno.serve(async (request) => {
  const secret = Deno.env.get('PUSH_WEBHOOK_SECRET');
  if (!secret || !timingSafeEqualStrings(request.headers.get('x-webhook-secret'), secret)) return json({ error: 'unauthorized' }, 401);

  let payload: { record?: NotificationRecord };
  try {
    payload = await request.json();
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  if (typeof payload.record?.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(payload.record.id)) return json({ error: 'bad_request' }, 400);

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  // Le destinataire, le texte et le lien viennent de la BASE (jamais du corps de la requête) : même avec le secret du webhook, on ne peut pas faire envoyer
  // un texte ou viser un destinataire de son choix ; seul l'identifiant d'une notification qui existe est pris en compte.
  const { data: stored } = await supabase
    .from('notifications')
    .select('id, recipient_id, agency_id, kind, severity, params, link_type, link_id, pushed_at, dismissed_at')
    .eq('id', payload.record.id)
    .maybeSingle();
  if (!stored) return json({ error: 'not_found' }, 404);
  const record = stored as NotificationRecord;
  if (record.pushed_at || record.dismissed_at) return json({ skipped: 'already_handled' });

  const { data: prefs } = await supabase
    .from('notification_preferences')
    .select('push_enabled, locale')
    .eq('user_id', record.recipient_id)
    .eq('agency_id', record.agency_id)
    .maybeSingle();
  if (prefs && prefs.push_enabled === false) return json({ skipped: 'push_disabled' });

  const { data: tokenRows } = await supabase.from('push_tokens').select('token').eq('user_id', record.recipient_id);
  const tokens = (tokenRows ?? []) as { token: string }[];
  const { data: webRows } = await supabase.from('web_push_subscriptions').select('endpoint, p256dh, auth').eq('user_id', record.recipient_id);
  const webSubscriptions = (webRows ?? []) as { endpoint: string; p256dh: string; auth: string }[];
  if (tokens.length === 0 && webSubscriptions.length === 0) return json({ skipped: 'no_device' });

  const locale: Locale = prefs?.locale === 'ar' ? 'ar' : 'fr';
  const text = renderPush(record.kind, record.params ?? {}, locale);
  let sent = 0;

  // 1) Téléphones avec l'application (service Expo Push).
  if (tokens.length > 0) {
    const messages = tokens.map(({ token }) => ({
      to: token,
      title: text.title,
      body: text.body,
      sound: 'default',
      priority: record.severity === 'urgent' ? 'high' : 'default',
      channelId: record.severity === 'urgent' ? 'urgent' : 'default',
      data: { notificationId: record.id, linkType: record.link_type, linkId: record.link_id },
    }));

    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(messages),
    });
    if (!response.ok && webSubscriptions.length === 0) return json({ error: 'push_service_error', status: response.status }, 502);

    if (response.ok) {
      // Un téléphone désinstallé / déconnecté est retiré de la liste.
      const result = (await response.json()) as { data?: { status: string; details?: { error?: string } }[] };
      const dead: string[] = [];
      (result.data ?? []).forEach((ticket, index) => {
        if (ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') dead.push(tokens[index].token);
      });
      if (dead.length > 0) await supabase.from('push_tokens').delete().in('token', dead);
      sent += messages.length - dead.length;
    }
  }

  // 2) Version web installée (Web Push, clés VAPID dans les secrets). Sans clés, on ignore simplement ce canal.
  const vapidPublic = Deno.env.get('VAPID_PUBLIC_KEY');
  const vapidPrivate = Deno.env.get('VAPID_PRIVATE_KEY');
  if (webSubscriptions.length > 0 && vapidPublic && vapidPrivate) {
    webpush.setVapidDetails(vapidSubject(Deno.env.get('VAPID_SUBJECT'), Deno.env.get('SUPABASE_URL')), vapidPublic, vapidPrivate);
    const payload = buildWebPayload({ title: text.title, body: text.body, notificationId: record.id, severity: record.severity });
    const deadEndpoints: string[] = [];
    await Promise.all(
      webSubscriptions.map(async (subscription) => {
        try {
          await webpush.sendNotification({ endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } }, payload, {
            TTL: 60 * 60 * 24,
            urgency: record.severity === 'urgent' ? 'high' : 'normal',
          });
          sent += 1;
        } catch (error) {
          if (isDeadSubscriptionStatus((error as { statusCode?: number }).statusCode)) deadEndpoints.push(subscription.endpoint);
        }
      })
    );
    if (deadEndpoints.length > 0) await supabase.from('web_push_subscriptions').delete().in('endpoint', deadEndpoints);
  }

  await supabase.from('notifications').update({ pushed_at: new Date().toISOString() }).eq('id', record.id);
  return json({ sent });
});
