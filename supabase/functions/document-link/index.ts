// M3ak — lien sécurisé (valable 48 heures) vers un PDF d'une location : avenant, reçu de paiement, reçu de caution.
//
// * L'appelant doit être membre de l'agence (lecture sous RLS de rental_documents).
// * La PREMIÈRE fois, le serveur lit le PDF, calcule son SHA-256 et le « scelle » ; ensuite il vérifie que l'empreinte n'a pas changé (sinon `pdf_tampered`).
// * Le lien est un lien signé du stockage, limité à 48 heures.
// * Ces PDF contiennent des montants : sans le droit de les voir, l'app peut les ENVOYER au client mais ne les ouvre pas (canOpen = false).

import { authenticate, json, SHARE_LINK_SECONDS, sha256Hex } from '../_shared/inspection-server.ts';

const BUCKET = 'rental-documents';
const MAX_PDF_BYTES = 25 * 1024 * 1024;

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
  if (typeof body.documentId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.documentId)) return json({ ok: false, error: 'invalid_request' }, 400);

  // Droit de voir ce document = lecture sous RLS des colonnes ouvertes (le chemin du fichier, lui, n'est pas lisible par l'appelant : on le lit avec le rôle service).
  const { data: doc } = await supabase.from('rental_documents').select('id, agency_id, rental_id').eq('id', body.documentId).maybeSingle();
  if (!doc) return json({ ok: false, error: 'not_found' }, 404);
  const { data: stored } = await admin.from('rental_documents').select('pdf_path').eq('id', doc.id).maybeSingle();
  const path = (stored?.pdf_path as string | undefined) ?? '';
  if (!path) return json({ ok: false, error: 'pdf_missing' }, 409);
  // Le fichier lu avec le rôle service doit être DANS le dossier de cette location (<agence>/<location>/).
  if (!path.startsWith(`${doc.agency_id}/${doc.rental_id}/`)) return json({ ok: false, error: 'pdf_missing' }, 409);

  const { data: file, error: downloadError } = await admin.storage.from(BUCKET).download(path);
  if (downloadError || !file) return json({ ok: false, error: 'pdf_missing' }, 409);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_PDF_BYTES) return json({ ok: false, error: 'pdf_invalid' }, 409);
  const hash = await sha256Hex(bytes);

  const { data: sealed } = await admin.from('rental_documents').select('pdf_sha256').eq('id', doc.id).maybeSingle();
  if (sealed?.pdf_sha256) {
    if (hash !== sealed.pdf_sha256) return json({ ok: false, error: 'pdf_tampered' }, 409);
  } else {
    const { error } = await admin.from('rental_documents').update({ pdf_sha256: hash }).eq('id', doc.id);
    if (error) return json({ ok: false, error: 'seal_failed' }, 500);
  }

  const { data: signed, error: signError } = await admin.storage.from(BUCKET).createSignedUrl(path, SHARE_LINK_SECONDS);
  if (signError || !signed?.signedUrl) return json({ ok: false, error: 'link_failed' }, 500);
  const { data: canOpen } = await supabase.rpc('can_see_amounts', { p_agency_id: doc.agency_id });
  return json({ ok: true, canOpen: canOpen === true, url: signed.signedUrl, sha256: hash, expiresAt: new Date(Date.now() + SHARE_LINK_SECONDS * 1000).toISOString() });
});
