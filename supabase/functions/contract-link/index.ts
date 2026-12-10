// M3ak — lien sécurisé (valable 48 heures) vers le PDF du contrat signé (contrat + carte des dommages), et empreinte SHA-256 du PDF.
//
// * L'appelant doit être membre de l'agence (lecture du contrat sous RLS) ; le contrat doit être signé et avoir un PDF.
// * La PREMIÈRE fois, le serveur lit le PDF, calcule son SHA-256 et le « scelle » avec le chemin du fichier (jamais modifiable ensuite).
//   Les fois suivantes, il relit le fichier scellé et vérifie que l'empreinte est toujours la même (sinon : `pdf_tampered`).
// * Le lien est un lien signé du stockage, limité à 48 heures ; en générer un nouveau ne change rien au fichier ni à l'empreinte.
// * Aucun montant n'est ajouté ni retiré ici : le PDF est le contrat du client.

import { authenticate, json, pathUnder, SHARE_LINK_SECONDS, sha256Hex } from '../_shared/inspection-server.ts';

const BUCKET = 'contract-pdfs';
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
  if (typeof body.contractId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.contractId)) return json({ ok: false, error: 'invalid_request' }, 400);

  const { data: contract } = await supabase.from('contracts').select('id, agency_id, statut, pdf_path, pdf_sha256, pdf_sealed_path').eq('id', body.contractId).maybeSingle();
  if (!contract) return json({ ok: false, error: 'not_found' }, 404);
  if (!['signe', 'en_cours', 'cloture'].includes(contract.statut as string)) return json({ ok: false, error: 'contract_not_signed' }, 409);

  const sealedPath = (contract.pdf_sealed_path as string | null) ?? null;
  const path = sealedPath ?? (contract.pdf_path as string | null);
  if (!path) return json({ ok: false, error: 'pdf_missing' }, 409);
  // Le fichier lu avec le rôle service doit être DANS le dossier de ce contrat (<agence>/<contrat>/) : jamais le fichier d'une autre agence.
  if (!pathUnder(path, contract.agency_id as string, contract.id as string)) return json({ ok: false, error: 'pdf_missing' }, 409);

  const { data: file, error: downloadError } = await admin.storage.from(BUCKET).download(path);
  if (downloadError || !file) return json({ ok: false, error: 'pdf_missing' }, 409);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_PDF_BYTES) return json({ ok: false, error: 'pdf_invalid' }, 409);
  const hash = await sha256Hex(bytes);

  if (contract.pdf_sha256) {
    if (hash !== contract.pdf_sha256) return json({ ok: false, error: 'pdf_tampered' }, 409);
  } else {
    const { error } = await admin.from('contracts').update({ pdf_sha256: hash, pdf_sealed_path: path }).eq('id', contract.id);
    if (error) return json({ ok: false, error: 'seal_failed' }, 500);
  }

  const { data: signed, error: signError } = await admin.storage.from(BUCKET).createSignedUrl(path, SHARE_LINK_SECONDS);
  if (signError || !signed?.signedUrl) return json({ ok: false, error: 'link_failed' }, 500);
  // Le PDF contient des montants : sans le droit de les voir, l'app peut l'ENVOYER au client mais ne l'ouvre ni ne l'affiche (canOpen = false).
  const { data: canOpen } = await supabase.rpc('can_see_amounts', { p_agency_id: contract.agency_id });
  return json({ ok: true, canOpen: canOpen === true, url: signed.signedUrl, sha256: hash, expiresAt: new Date(Date.now() + SHARE_LINK_SECONDS * 1000).toISOString() });
});
