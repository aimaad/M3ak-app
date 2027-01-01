import { subscriptionData, urlBase64ToUint8Array } from '../web-push';
import { buildWebPayload, isDeadSubscriptionStatus, vapidSubject } from '../../../../supabase/functions/send-push/web-push-logic';

describe('Web Push : côté application', () => {
  it('convertit la clé VAPID (base64 URL-safe) en octets', () => {
    // « AQID » = octets 1, 2, 3 ; « -_8 » = 0xFB 0xFF (alphabet URL-safe, sans remplissage).
    expect(Array.from(urlBase64ToUint8Array('AQID'))).toEqual([1, 2, 3]);
    expect(Array.from(urlBase64ToUint8Array('-_8'))).toEqual([0xfb, 0xff]);
  });

  it("extrait endpoint et clés de l'abonnement, refuse un abonnement incomplet", () => {
    const ok = { endpoint: 'https://web.push.apple.com/abc', toJSON: () => ({ keys: { p256dh: 'P'.repeat(30), auth: 'A'.repeat(12) } }) };
    expect(subscriptionData(ok)).toEqual({ endpoint: 'https://web.push.apple.com/abc', p256dh: 'P'.repeat(30), auth: 'A'.repeat(12) });
    expect(subscriptionData({ endpoint: 'https://x.example/y', toJSON: () => ({}) })).toBeNull();
    expect(subscriptionData({ endpoint: '', toJSON: () => ({ keys: { p256dh: 'p', auth: 'a' } }) })).toBeNull();
  });
});

describe('Web Push : côté serveur (send-push)', () => {
  it('le contenu envoyé au navigateur porte titre, texte, identifiant et urgence', () => {
    const payload = JSON.parse(buildWebPayload({ title: 'Retour en retard', body: 'Karim n\'a pas rendu la voiture.', notificationId: 'n1', severity: 'urgent' }));
    expect(payload).toEqual({ title: 'Retour en retard', body: "Karim n'a pas rendu la voiture.", notificationId: 'n1', urgent: true });
    expect(JSON.parse(buildWebPayload({ title: 't', body: 'b', notificationId: 'n2', severity: 'info' })).urgent).toBe(false);
  });

  it('retire les abonnements disparus (404, 410) mais pas les pannes passagères', () => {
    expect(isDeadSubscriptionStatus(410)).toBe(true);
    expect(isDeadSubscriptionStatus(404)).toBe(true);
    expect(isDeadSubscriptionStatus(500)).toBe(false);
    expect(isDeadSubscriptionStatus(undefined)).toBe(false);
  });

  it("choisit une adresse « sub » valide pour VAPID, sans jamais exiger d'e-mail personnel", () => {
    expect(vapidSubject('mailto:contact@exemple.ma', 'https://abc.supabase.co')).toBe('mailto:contact@exemple.ma');
    expect(vapidSubject('pas valide', 'https://abc.supabase.co')).toBe('https://abc.supabase.co');
    expect(vapidSubject(undefined, undefined)).toBe('https://bibip.app');
  });
});
