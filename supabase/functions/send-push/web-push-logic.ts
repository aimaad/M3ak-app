// M3ak — logique pure de l'envoi sur la version web (Web Push), testée avec Jest.

export type WebPushInput = { title: string; body: string; notificationId: string; severity: string };

/** Contenu JSON lu par public/sw.js. Le texte vient du serveur (même texte que le push du téléphone). */
export function buildWebPayload(input: WebPushInput): string {
  return JSON.stringify({ title: input.title, body: input.body, notificationId: input.notificationId, urgent: input.severity === 'urgent' });
}

/** Le service de notifications du navigateur répond 404 ou 410 quand l'abonnement n'existe plus (app désinstallée, permission retirée). */
export function isDeadSubscriptionStatus(status: unknown): boolean {
  return status === 404 || status === 410;
}

/** « sub » du jeton VAPID : une adresse https (ou mailto:) ; à défaut, l'adresse du projet Supabase. */
export function vapidSubject(configured: string | undefined | null, fallbackUrl: string | undefined | null): string {
  const value = (configured ?? '').trim();
  if (/^(https:\/\/|mailto:)\S+$/.test(value)) return value;
  const fallback = (fallbackUrl ?? '').trim();
  return /^https:\/\/\S+$/.test(fallback) ? fallback : 'https://bibip.app';
}
