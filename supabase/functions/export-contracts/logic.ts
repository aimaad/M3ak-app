// M3ak — export des contrats : logique PURE (sans Deno ni réseau), testée avec Jest.
//   * choix des genres de PDF, contrôle de la demande ;
//   * ZIP « stocké » (sans compression : les PDF sont déjà compressés) écrit à la main, donc aucune dépendance ;
//   * sommaire.csv : séparateur « ; », UTF-8 avec BOM (Excel), jamais de montant.

export const MAX_RANGE_MONTHS = 3;
export const MAX_FILES = 400;
/** Plafond de mémoire de la fonction : au-delà, on demande une période plus courte. */
export const MAX_TOTAL_BYTES = 90 * 1024 * 1024;
export const LINK_SECONDS = 60 * 60;
export const EXPORT_BUCKET = 'contract-exports';
export const KINDS = ['contracts', 'avenants', 'receipts'] as const;
export type ExportKind = (typeof KINDS)[number];

export type ExportRequest = { agencyId: string; from: string; to: string; kinds: ExportKind[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Contrôle de la demande de l'app ; renvoie un code d'erreur lisible plutôt que de planter. */
export function parseRequest(body: unknown): { ok: true; value: ExportRequest } | { ok: false; error: 'invalid_request' | 'range_invalid' | 'kinds_invalid' } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'invalid_request' };
  const b = body as Record<string, unknown>;
  if (typeof b.agencyId !== 'string' || !UUID.test(b.agencyId)) return { ok: false, error: 'invalid_request' };
  const from = typeof b.from === 'string' ? Date.parse(b.from) : NaN;
  const to = typeof b.to === 'string' ? Date.parse(b.to) : NaN;
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return { ok: false, error: 'range_invalid' };
  const kinds = Array.isArray(b.kinds) ? [...new Set(b.kinds)] : ['contracts'];
  if (kinds.length === 0 || !kinds.every((k): k is ExportKind => (KINDS as readonly unknown[]).includes(k))) return { ok: false, error: 'kinds_invalid' };
  return { ok: true, value: { agencyId: b.agencyId, from: new Date(from).toISOString(), to: new Date(to).toISOString(), kinds: kinds as ExportKind[] } };
}

/** Une ligne de `contracts_export_list` (déjà filtrée par les droits de l'appelant). */
export type ListedFile = {
  kind: string; contract_numero: string | null; rental_numero: string | null; customer_name: string | null; plate: string | null;
  depart: string | null; retour: string | null; rental_status: string | null; contract_status: string | null;
  file_name: string; bucket: string; pdf_path: string | null; pdf_sha256: string | null; missing: boolean; rental_id: string; ref_id: string;
};

export type Control = 'ok' | 'non_scelle' | 'empreinte_differente' | 'manquant';

/** Résultat du contrôle d'un fichier : manquant, empreinte du serveur qui ne correspond plus, ou fichier pas encore scellé. */
export function controlOf(row: Pick<ListedFile, 'pdf_sha256'>, computedSha: string | null): Control {
  if (computedSha === null) return 'manquant';
  if (!row.pdf_sha256) return 'non_scelle';
  return row.pdf_sha256 === computedSha ? 'ok' : 'empreinte_differente';
}

/** Un chemin lu avec le rôle service doit rester dans le dossier de l'agence : jamais le fichier d'une autre agence. */
export function pathInAgency(path: string | null, agencyId: string): boolean {
  return !!path && path.startsWith(`${agencyId}/`) && !path.split('/').includes('..');
}

export type Entry = { row: ListedFile; sha256: string | null; control: Control; bytes: number };

// ------------------------------------------------------------------ sommaire.csv
const HEADERS = ['Référence contrat', 'Référence location', 'Client', 'Plaque', 'Départ', 'Retour', 'Statut', 'Fichier', 'Empreinte SHA-256', 'Contrôle'];
const CONTROL_LABELS: Record<Control, string> = { ok: 'ok', non_scelle: 'non scellé', empreinte_differente: 'empreinte différente', manquant: 'PDF manquant' };
const KIND_LABELS: Record<string, string> = { contract: 'contrat', avenant: 'avenant', receipt_payment: 'reçu de paiement', receipt_deposit: 'reçu de caution', notice: 'mise en demeure', file_cover: 'page de garde et historique', photo_depart: 'photo de départ' };

/** Heure du Maroc (document fabriqué par le serveur) : « 2026-12-11 14:30 ». */
export function moroccoStamp(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

/** Cellule CSV : entre guillemets si elle contient « ; », un guillemet ou un saut de ligne ; neutralise les formules Excel (=, +, -, @). */
export function csvCell(value: string | null | undefined): string {
  let text = (value ?? '').replace(/\r?\n/g, ' ');
  if (/^[=+\-@]/.test(text) && !/^\d{4}-\d{2}-\d{2}/.test(text)) text = `'${text}`;
  return /[;"]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Contenu de sommaire.csv (BOM UTF-8 + séparateur « ; » + fins de ligne Windows). Un contrat sans PDF reste listé : « PDF manquant ». */
export function summaryCsv(entries: Entry[]): string {
  const lines = [HEADERS.join(';')];
  for (const { row, sha256, control } of entries) {
    const missing = control === 'manquant';
    const status = [KIND_LABELS[row.kind] ?? row.kind, row.contract_status ?? row.rental_status ?? ''].filter(Boolean).join(' · ');
    lines.push([
      row.contract_numero, row.rental_numero, row.customer_name, row.plate, moroccoStamp(row.depart), moroccoStamp(row.retour), status,
      missing ? CONTROL_LABELS.manquant : row.file_name, missing ? '' : sha256, CONTROL_LABELS[control],
    ].map(csvCell).join(';'));
  }
  return `﻿${lines.join('\r\n')}\r\n`;
}

// ------------------------------------------------------------------ ZIP « stocké »
let crcTable: Uint32Array | null = null;
export function crc32(data: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = crcTable[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export type ZipEntry = { name: string; data: Uint8Array };

function dosDateTime(date: Date): { time: number; day: number } {
  const year = Math.max(1980, date.getUTCFullYear());
  return { time: (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | (date.getUTCSeconds() >> 1), day: ((year - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate() };
}

/** Écrit un ZIP sans compression (méthode 0), noms en UTF-8. Un seul tampon mémoire : la taille totale est calculée d'avance. */
export function buildZip(entries: ZipEntry[], now: Date = new Date()): Uint8Array {
  const encoder = new TextEncoder();
  const names = entries.map((e) => encoder.encode(e.name));
  const total = entries.reduce((sum, e, i) => sum + 30 + names[i].length + e.data.length + 46 + names[i].length, 22);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  const { time, day } = dosDateTime(now);
  let offset = 0;
  const central: { crc: number; size: number; offset: number }[] = [];
  entries.forEach((entry, i) => {
    const crc = crc32(entry.data);
    central.push({ crc, size: entry.data.length, offset });
    view.setUint32(offset, 0x04034b50, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 0x0800, true); // noms en UTF-8
    view.setUint16(offset + 8, 0, true); // stocké
    view.setUint16(offset + 10, time, true);
    view.setUint16(offset + 12, day, true);
    view.setUint32(offset + 14, crc, true);
    view.setUint32(offset + 18, entry.data.length, true);
    view.setUint32(offset + 22, entry.data.length, true);
    view.setUint16(offset + 26, names[i].length, true);
    view.setUint16(offset + 28, 0, true);
    out.set(names[i], offset + 30);
    out.set(entry.data, offset + 30 + names[i].length);
    offset += 30 + names[i].length + entry.data.length;
  });
  const centralStart = offset;
  entries.forEach((entry, i) => {
    const c = central[i];
    view.setUint32(offset, 0x02014b50, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 20, true);
    view.setUint16(offset + 8, 0x0800, true);
    view.setUint16(offset + 10, 0, true);
    view.setUint16(offset + 12, time, true);
    view.setUint16(offset + 14, day, true);
    view.setUint32(offset + 16, c.crc, true);
    view.setUint32(offset + 20, c.size, true);
    view.setUint32(offset + 24, c.size, true);
    view.setUint16(offset + 28, names[i].length, true);
    view.setUint32(offset + 42, c.offset, true);
    out.set(names[i], offset + 46);
    offset += 46 + names[i].length;
  });
  view.setUint32(offset, 0x06054b50, true);
  view.setUint16(offset + 8, entries.length, true);
  view.setUint16(offset + 10, entries.length, true);
  view.setUint32(offset + 12, offset - centralStart, true);
  view.setUint32(offset + 16, centralStart, true);
  return out;
}

/** Nom du ZIP téléchargé : « contrats_2026-12-01_2026-12-11.zip ». */
export function zipFileName(from: string, to: string): string {
  return `contrats_${from.slice(0, 10)}_${new Date(Date.parse(to) - 1000).toISOString().slice(0, 10)}.zip`;
}

/** Deux fichiers ne portent jamais le même nom dans le ZIP (sinon l'un écraserait l'autre). */
export function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const n = seen.get(name) ?? 0;
    seen.set(name, n + 1);
    if (n === 0) return name;
    const dot = name.lastIndexOf('.');
    return dot > 0 ? `${name.slice(0, dot)}_${n + 1}${name.slice(dot)}` : `${name}_${n + 1}`;
  });
}
