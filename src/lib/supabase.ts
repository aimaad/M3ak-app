import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import 'react-native-url-polyfill/auto';

import { sessionStorage } from './secure-session';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

let client: SupabaseClient | undefined;

// Agence de l'utilisateur pour les appels aux fonctions serveur (en-tête `x-agency-id`) : le serveur vérifie l'appartenance à CETTE agence
// et ne prend jamais « la première ». Renseignée par `getMyAgencyMembership` ; vidée à la déconnexion.
let currentAgencyId: string | null = null;
export function setCurrentAgencyId(agencyId: string | null): void {
  currentAgencyId = agencyId;
}
export function getCurrentAgencyId(): string | null {
  return currentAgencyId;
}
/** En-têtes à joindre à un appel direct vers une fonction serveur (hors client Supabase). */
export function agencyHeaders(): Record<string, string> {
  return currentAgencyId ? { 'x-agency-id': currentAgencyId } : {};
}

/** `fetch` du client : ajoute l'agence aux appels de fonctions serveur (/functions/v1/) sans rien changer ailleurs. */
const agencyFetch: typeof fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
  if (currentAgencyId && url.includes('/functions/v1/')) {
    const headers = new Headers(init?.headers ?? (typeof input === 'object' && 'headers' in input ? (input as Request).headers : undefined));
    if (!headers.has('x-agency-id')) headers.set('x-agency-id', currentAgencyId);
    return fetch(input, { ...init, headers });
  }
  return fetch(input, init);
};

// Clé "anon" publique : elle est faite pour être présente côté client.
// La sécurité repose sur les policies RLS de Supabase, pas sur le secret de cette clé.
// Le client n'est créé qu'à la première utilisation, pour ne pas faire planter l'app
// tant que le projet Supabase (Étape 0, partie authentification) n'est pas branché.
export function getSupabase(): SupabaseClient {
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      'EXPO_PUBLIC_SUPABASE_URL et EXPO_PUBLIC_SUPABASE_ANON_KEY doivent être définis dans .env (voir .env.example).'
    );
  }

  if (!client) {
    client = createClient(supabaseUrl, supabaseAnonKey, {
      global: { fetch: agencyFetch },
      auth: {
        // Session dans le coffre sécurisé du téléphone (voir secure-session.ts), plus dans un fichier lisible.
        storage: sessionStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
  }

  return client;
}

/**
 * Identifiant de l'utilisateur connecté, lu depuis la session locale (déjà
 * rafraîchie automatiquement par le client). Préférer à `auth.getUser()`,
 * qui revalide via un appel réseau séparé et peut échouer ponctuellement
 * sur mobile alors que la session est bien valide.
 */
export async function getCurrentUserId(): Promise<string | null> {
  const { data } = await getSupabase().auth.getSession();
  return data.session?.user.id ?? null;
}
