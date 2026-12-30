// M3ak — envoi par e-mail du code propriétaire, depuis la console d'administration web.
//
// Réservé à l'administrateur de la plateforme : l'appelant est vérifié avec son propre jeton (is_platform_admin()).
// Le code est généré par la base (admin_create_agency / admin_reissue_owner_code) ; cette fonction ne fait qu'envoyer
// l'e-mail. Sans configuration SMTP ou en cas d'échec, la console affiche quand même le code à transmettre à la main.
// Secrets SMTP : voir _shared/mailer.ts. Aucune donnée n'est enregistrée par cette fonction.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

import { sendMail } from '../_shared/mailer.ts';
import { buildOwnerCodeEmail, isValidMailAddress, isValidOwnerCode } from '../_shared/owner-code-email.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } });
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        ...CORS_HEADERS,
        'Access-Control-Allow-Headers': request.headers.get('Access-Control-Request-Headers') ?? CORS_HEADERS['Access-Control-Allow-Headers'],
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
      },
    });
  }
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const authorization = request.headers.get('Authorization');
  if (!authorization) return json({ error: 'not_authenticated' }, 401);

  // Client agissant AU NOM de l'appelant : on vérifie qu'il est administrateur de la plateforme.
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const admin = await supabase.rpc('is_platform_admin');
  if (admin.error || admin.data !== true) return json({ error: 'not_allowed' }, 403);

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_request' }, 400);
  }
  if (!isValidMailAddress(body.email) || !isValidOwnerCode(body.code) || typeof body.agencyName !== 'string' || body.agencyName.trim().length < 2) {
    return json({ error: 'invalid_request' }, 400);
  }

  const { subject, text, html } = buildOwnerCodeEmail({
    to: body.email,
    agencyName: body.agencyName,
    code: body.code,
    prenom: typeof body.prenom === 'string' ? body.prenom : undefined,
  });
  const result = await sendMail({ to: body.email.trim(), subject, text, html });
  return json({ emailSent: result.sent, emailError: result.error ?? null });
});
