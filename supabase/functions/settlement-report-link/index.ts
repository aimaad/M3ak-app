// M3ak — lien sécurisé (48 heures) vers le rapport de retour (PDF : photos avant/après, lignes de retenue, signatures) et empreinte SHA-256 du PDF.
// Réservé au propriétaire et au responsable (la retenue n'est lisible que par eux : la lecture se fait sous RLS avec leur session).
// La première fois, le serveur lit le PDF, calcule son SHA-256 et le scelle ; ensuite il vérifie que le fichier scellé n'a pas changé.

import { authenticate, json, pathUnder, SHARE_LINK_SECONDS, sha256Hex } from '../_shared/inspection-server.ts';

const BUCKET = 'contract-pdfs';
const MAX_PDF_BYTES = 40 * 1024 * 1024;

Deno.serve(async (request) => {
  const auth = await authenticate(request);
  if (auth instanceof Response) return auth;
  const { supabase, admin } = auth;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: 'invalid_request' }, 400);
  }
  if (typeof body.settlementId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.settlementId)) return json({ ok: false, error: 'invalid_request' }, 400);

  const { data: settlement } = await supabase.from('deposit_settlements').select('id, agency_id, report_path, report_sha256').eq('id', body.settlementId).maybeSingle();
  if (!settlement) return json({ ok: false, error: 'not_found' }, 404);
  const path = settlement.report_path as string | null;
  if (!path) return json({ ok: false, error: 'report_missing' }, 409);
  // Fichier lu avec le rôle service : uniquement dans le dossier de l'agence de cette retenue.
  if (!pathUnder(path, settlement.agency_id as string)) return json({ ok: false, error: 'report_missing' }, 409);

  const { data: file, error: downloadError } = await admin.storage.from(BUCKET).download(path);
  if (downloadError || !file) return json({ ok: false, error: 'report_missing' }, 409);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_PDF_BYTES) return json({ ok: false, error: 'report_invalid' }, 409);
  const hash = await sha256Hex(bytes);

  if (settlement.report_sha256) {
    if (hash !== settlement.report_sha256) return json({ ok: false, error: 'report_tampered' }, 409);
  } else {
    const { error } = await admin.from('deposit_settlements').update({ report_sha256: hash }).eq('id', settlement.id);
    if (error) return json({ ok: false, error: 'seal_failed' }, 500);
  }

  const { data: signed, error: signError } = await admin.storage.from(BUCKET).createSignedUrl(path, SHARE_LINK_SECONDS);
  if (signError || !signed?.signedUrl) return json({ ok: false, error: 'link_failed' }, 500);
  // Le rapport contient les montants retenus : on peut l'ouvrir si on voit les montants OU si on peut valider la retenue (exception prévue) ; sinon, envoi seulement.
  const [{ data: sees }, { data: validates }] = await Promise.all([
    supabase.rpc('can_see_amounts', { p_agency_id: settlement.agency_id }),
    supabase.rpc('can_validate_settlement', { p_agency_id: settlement.agency_id }),
  ]);
  return json({ ok: true, canOpen: sees === true || validates === true, url: signed.signedUrl, sha256: hash, expiresAt: new Date(Date.now() + SHARE_LINK_SECONDS * 1000).toISOString() });
});
