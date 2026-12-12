// M3ak — export des contrats : un ZIP des PDF DÉJÀ stockés (contrats signés, avenants, reçus) + sommaire.csv. Rien n'est régénéré ni modifié.
//
// * Droits : contrôlés côté serveur par `contracts_export_list` (propriétaire, et qui voit les montants : ces PDF en contiennent). Période de 3 mois au plus.
// * Les fichiers sont lus avec le rôle service, mais seulement ceux que la liste (filtrée par les droits de l'appelant) désigne, et seulement dans le dossier de l'agence.
// * Un contrat signé sans PDF stocké figure dans le sommaire avec « PDF manquant » ; l'export continue.
// * Pour chaque fichier le serveur calcule le SHA-256 et le compare à l'empreinte scellée (sinon « empreinte différente » dans le sommaire) ; il ne scelle rien ici.
// * Le ZIP est déposé dans un bucket privé ; l'app reçoit un lien signé valable 1 heure. L'export est noté dans l'historique de l'agence (qui, quand, quelle période).

import { authenticate, json, sha256Hex } from '../_shared/inspection-server.ts';
import {
  buildZip, controlOf, EXPORT_BUCKET, LINK_SECONDS, MAX_FILES, MAX_TOTAL_BYTES, parseRequest, pathInAgency, summaryCsv, uniqueNames, zipFileName,
  type Entry, type ListedFile, type ZipEntry,
} from './logic.ts';

const ERRORS: Record<string, number> = { export_forbidden: 403, range_too_long: 400, range_invalid: 400, kinds_invalid: 400 };
const MAX_PDF_BYTES = 25 * 1024 * 1024;
const CLEAN_AFTER_MS = 24 * 60 * 60 * 1000;

Deno.serve(async (request) => {
  const auth = await authenticate(request);
  if (auth instanceof Response) return auth;
  const { supabase, admin } = auth;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ ok: false, error: 'invalid_request' }, 400);
  }
  const parsed = parseRequest(raw);
  if (!parsed.ok) return json({ ok: false, error: parsed.error }, 400);
  const { agencyId, from, to, kinds } = parsed.value;

  // La liste elle-même fait le contrôle des droits, de la période et des genres (avec l'identité de l'appelant).
  const { data, error } = await supabase.rpc('contracts_export_list', { p_agency_id: agencyId, p_from: from, p_to: to, p_kinds: kinds });
  if (error) {
    const code = Object.keys(ERRORS).find((key) => error.message?.includes(key));
    return json({ ok: false, error: code ?? 'export_failed' }, code ? ERRORS[code] : 500);
  }
  const rows = (data ?? []) as ListedFile[];
  if (rows.length === 0) return json({ ok: false, error: 'nothing_to_export' }, 404);
  if (rows.length > MAX_FILES) return json({ ok: false, error: 'export_too_large' }, 413);

  const entries: Entry[] = [];
  const files: ZipEntry[] = [];
  const names = uniqueNames(rows.map((r) => r.file_name));
  let totalBytes = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = { ...rows[i], file_name: names[i] };
    let bytes: Uint8Array | null = null;
    if (row.pdf_path && pathInAgency(row.pdf_path, agencyId)) {
      const { data: file } = await admin.storage.from(row.bucket).download(row.pdf_path);
      if (file) {
        const content = new Uint8Array(await file.arrayBuffer());
        if (content.byteLength > 0 && content.byteLength <= MAX_PDF_BYTES) bytes = content;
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

  const path = `${agencyId}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.zip`;
  const { error: uploadError } = await admin.storage.from(EXPORT_BUCKET).upload(path, zip, { contentType: 'application/zip', upsert: false });
  if (uploadError) return json({ ok: false, error: 'export_failed' }, 500);
  const { data: signed, error: signError } = await admin.storage.from(EXPORT_BUCKET).createSignedUrl(path, LINK_SECONDS, { download: zipFileName(from, to) });
  if (signError || !signed?.signedUrl) return json({ ok: false, error: 'link_failed' }, 500);

  // Historique de l'agence : qui, quand (heure du serveur), quelle période. Une seconde vérification des droits est faite par la fonction SQL.
  const { error: logError } = await supabase.rpc('log_contracts_export', { p_agency_id: agencyId, p_from: from, p_to: to, p_kinds: kinds, p_files: files.length, p_missing: missing });
  if (logError) return json({ ok: false, error: 'export_failed' }, 500);

  // Ménage : les anciens ZIP de l'agence (plus de 24 h) sont supprimés ; le lien d'1 heure ne les atteint plus de toute façon.
  try {
    const { data: old } = await admin.storage.from(EXPORT_BUCKET).list(agencyId, { limit: 100 });
    const stale = (old ?? []).filter((f) => f.created_at && Date.now() - Date.parse(f.created_at) > CLEAN_AFTER_MS).map((f) => `${agencyId}/${f.name}`);
    if (stale.length) await admin.storage.from(EXPORT_BUCKET).remove(stale);
  } catch {
    // le ménage n'empêche jamais l'export
  }

  return json({
    ok: true, url: signed.signedUrl, fileName: zipFileName(from, to), files: files.length, listed: rows.length, missing, bytes: zip.byteLength,
    expiresAt: new Date(Date.now() + LINK_SECONDS * 1000).toISOString(),
  });
});
