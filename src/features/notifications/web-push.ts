// Notifications de la version web installée (Web Push) : abonnement du navigateur, sans dépendance.
// Sur iPhone, Apple ne les autorise que si BIBIP est ajoutée à l'écran d'accueil (iOS 16.4 ou plus) et après un appui de l'utilisateur.
import { Platform } from 'react-native';

export type WebPushState = 'unsupported' | 'needs_install' | 'denied' | 'available' | 'enabled';

export type WebPushSubscriptionData = { endpoint: string; p256dh: string; auth: string };

type BrowserWindow = {
  Notification?: { permission: 'default' | 'granted' | 'denied'; requestPermission: () => Promise<'default' | 'granted' | 'denied'> };
  PushManager?: unknown;
  matchMedia?: (query: string) => { matches: boolean };
  navigator?: { serviceWorker?: ServiceWorkerLike; standalone?: boolean; userAgent?: string };
};
type PushSubscriptionLike = { endpoint: string; toJSON: () => { keys?: { p256dh?: string; auth?: string } } };
type RegistrationLike = { pushManager: { getSubscription: () => Promise<PushSubscriptionLike | null>; subscribe: (options: { userVisibleOnly: boolean; applicationServerKey: Uint8Array }) => Promise<PushSubscriptionLike> } };
type ServiceWorkerLike = { register: (url: string) => Promise<unknown>; ready: Promise<RegistrationLike> };

const browser = (): BrowserWindow => globalThis as unknown as BrowserWindow;

/** Clé publique VAPID (publique par conception ; la clé privée reste dans les secrets Supabase). */
export const vapidPublicKey = (): string => process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY ?? '';

/** Convertit la clé VAPID (base64 « URL-safe ») au format attendu par le navigateur. */
export function urlBase64ToUint8Array(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  const raw = atob(padded);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

/** Extrait de l'abonnement du navigateur les trois valeurs stockées en base ; null si elles manquent. */
export function subscriptionData(subscription: PushSubscriptionLike): WebPushSubscriptionData | null {
  const keys = subscription.toJSON().keys;
  if (!subscription.endpoint || !keys?.p256dh || !keys.auth) return null;
  return { endpoint: subscription.endpoint, p256dh: keys.p256dh, auth: keys.auth };
}

function isIos(): boolean {
  return /iPhone|iPad|iPod/i.test(browser().navigator?.userAgent ?? '');
}

function isInstalled(): boolean {
  const w = browser();
  return w.navigator?.standalone === true || w.matchMedia?.('(display-mode: standalone)').matches === true;
}

/** Ce que le navigateur permet : gère le cas iPhone où il faut d'abord installer l'application. */
export async function getWebPushState(): Promise<WebPushState> {
  if (Platform.OS !== 'web') return 'unsupported';
  const w = browser();
  if (!vapidPublicKey()) return 'unsupported';
  if (isIos() && !isInstalled()) return 'needs_install';
  if (!w.navigator?.serviceWorker || !w.PushManager || !w.Notification) return 'unsupported';
  if (w.Notification.permission === 'denied') return 'denied';
  try {
    await w.navigator.serviceWorker.register('/sw.js');
    const existing = await (await w.navigator.serviceWorker.ready).pushManager.getSubscription();
    return existing && w.Notification.permission === 'granted' ? 'enabled' : 'available';
  } catch {
    return 'unsupported';
  }
}

/** À appeler après un appui de l'utilisateur (exigé par iOS) : demande l'autorisation puis renvoie l'abonnement, null si refus. */
export async function subscribeWebPush(): Promise<WebPushSubscriptionData | null> {
  const w = browser();
  if (Platform.OS !== 'web' || !w.navigator?.serviceWorker || !w.Notification) return null;
  const permission = w.Notification.permission === 'granted' ? 'granted' : await w.Notification.requestPermission();
  if (permission !== 'granted') return null;
  await w.navigator.serviceWorker.register('/sw.js');
  const registration = await w.navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidPublicKey()) }));
  return subscriptionData(subscription);
}

/** Endpoint de l'abonnement actuel de ce navigateur (pour le retirer à la déconnexion). */
export async function currentWebPushEndpoint(): Promise<string | null> {
  const w = browser();
  if (Platform.OS !== 'web' || !w.navigator?.serviceWorker) return null;
  try {
    return (await (await w.navigator.serviceWorker.ready).pushManager.getSubscription())?.endpoint ?? null;
  } catch {
    return null;
  }
}
