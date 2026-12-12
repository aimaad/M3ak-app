// M3ak — dossier de non-restitution : un ZIP des fichiers DÉJÀ stockés (page de garde + historique, contrat signé, avenants, reçus, mises en demeure, photos de départ) + sommaire.csv.
//
// * Droits : contrôlés côté serveur par `non_return_file_list` (propriétaire qui voit les montants). Aucune lecture hors du dossier de l'agence.
// * Rien n'est régénéré ni modifié : les originaux sont copiés tels quels. Un fichier manquant figure dans le sommaire (« PDF manquant ») ; le dossier continue.
// * Pour chaque fichier le serveur calcule le SHA-256 et le compare à l'empreinte scellée (sinon « empreinte différente » / « non scellé »).
// * Le ZIP est déposé dans le bucket privé « contract-exports » ; l'app reçoit un lien signé d'1 heure. Le dossier est noté dans l'historique de la location (`log_non_return_file`).

import { authenticate, json, sha256Hex } from '../_shared/inspection-server.ts';
import {
  buildZip, controlOf, EXPORT_BUCKET, LINK_SECONDS, MAX_TOTAL_BYTES, pathInAgency, summaryCsv, uniqueNames,
  type Entry, type ListedFile, type ZipEntry,
} from '../export-contracts/logic.ts';

const ERRORS: Record<string, number> = { file_not_allowed: 403, file_not_found: 404, rental_not_found: 404 };
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const CLEAN_AFTER_MS = 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  const rentalId = body?.rentalId;
  const fileId = body?.fileId;
  if (typeof rentalId !== 'string' || !UUID.test(rentalId) || typeof fileId !== 'string' || !UUID.test(fileId)) return json({ ok: false, error: 'invalid_request' }, 400);

  // La liste fait le contrôle des droits avec l'identité de l'appelant.
  const { data, error } = await supabase.rpc('non_return_file_list', { p_rental_id: rentalId, p_file_id: fileId });
  if (error) {
    const code = Object.keys(ERRORS).find((key) => error.message?.includes(key));
    return json({ ok: false, error: code ?? 'export_failed' }, code ? ERRORS[code] : 500);
  }
  const rows = (data ?? []) as ListedFile[];
  if (rows.length === 0) return json({ ok: false, error: 'nothing_to_export' }, 404);

  const { data: rental } = await supabase.from('rentals').select('agency_id, numero').eq('id', rentalId).maybeSingle();
  const agencyId = (rental as { agency_id?: string } | null)?.agency_id;
  if (!agencyId) return json({ ok: false, error: 'rental_not_found' }, 404);
  const rentalNumero = String((rental as { numero?: string }).numero ?? rentalId).replace(/[^A-Za-z0-9_.-]/g, '_');

  const names = uniqueNames(rows.map((r) => r.file_name));
  const entries: Entry[] = [];
  const files: ZipEntry[] = [];
  let totalBytes = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = { ...rows[i], file_name: names[i] };
    let bytes: Uint8Array | null = null;
    if (row.pdf_path && pathInAgency(row.pdf_path, agencyId)) {
      const { data: file } = await admin.storage.from(row.bucket).download(row.pdf_path);
      if (file) {
        const content = new Uint8Array(await file.arrayBuffer());
        if (content.byteLength > 0 && content.byteLength <= MAX_FILE_BYTES) bytes = content;
      }
    }
    if (!bytes) {
      entries.push({ row, sha256: null, control: 'manquant', bytes: 0 });
      continue;
    }
    totalBytes += bytes.byteLength;
    if (totalBytes > MAX_TOTAL_BYTES) return json({ ok: false, error: 'export_too_large' }, 413);
    const sha = await sha256Hex(bytes);
    entries.push({ row, sha256: sha, control: controlOf(row, sha), bytes: bytes.byteLength });
    files.push({ name: row.file_name, data: bytes });
  }

  const csv = new TextEncoder().encode(summaryCsv(entries));
  const zip = buildZip([{ name: 'sommaire.csv', data: csv }, ...files]);
  const missing = entries.filter((e) => e.control === 'manquant').length;
  const fileName = `dossier-non-restitution_${rentalNumero}.zip`;

  const path = `${agencyId}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.zip`;
  const { error: uploadError } = await admin.storage.from(EXPORT_BUCKET).upload(path, zip, { contentType: 'application/zip', upsert: false });
  if (uploadError) return json({ ok: false, error: 'export_failed' }, 500);
  const { data: signed, error: signError } = await admin.storage.from(EXPORT_BUCKET).createSignedUrl(path, LINK_SECONDS, { download: fileName });
  if (signError || !signed?.signedUrl) return json({ ok: false, error: 'link_failed' }, 500);

  // Historique de la location : écrit seulement maintenant que le ZIP existe.
  const { error: logError } = await supabase.rpc('log_non_return_file', { p_rental_id: rentalId, p_file_id: fileId, p_files: files.length, p_missing: missing });
  if (logError) return json({ ok: false, error: 'export_failed' }, 500);

  try {
    const { data: old } = await admin.storage.from(EXPORT_BUCKET).list(agencyId, { limit: 100 });
    const stale = (old ?? []).filter((f) => f.created_at && Date.now() - Date.parse(f.created_at) > CLEAN_AFTER_MS).map((f) => `${agencyId}/${f.name}`);
    if (stale.length) await admin.storage.from(EXPORT_BUCKET).remove(stale);
  } catch {
    // le ménage n'empêche jamais le dossier
  }

  return json({ ok: true, url: signed.signedUrl, fileName, files: files.length, missing, bytes: zip.byteLength, expiresAt: new Date(Date.now() + LINK_SECONDS * 1000).toISOString() });
});
