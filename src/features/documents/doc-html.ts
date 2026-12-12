import { escapeHtml, PRINT_SIZE } from '@/features/contracts/template-render';
import { signatureToSvg, type HandwrittenSignature } from '@/features/signatures/signature';

export type DocAgency = { nom: string; raisonSociale?: string | null; adresse?: string | null; ville?: string | null; telephone?: string | null; email?: string | null };
export type DocRow = { label: string; value: string; strong?: boolean };
export type DocSignature = { label: string; caption: string; signature: HandwrittenSignature | null };

export type DocInput = {
  /** Titre du document, ex. « Avenant n°1 au contrat de location ». */
  title: string;
  /** Numéro de référence (location). */
  reference: string;
  /** Date et heure du serveur, déjà mises en forme. */
  dateLabel: string;
  agency: DocAgency;
  logoDataUri?: string | null;
  rows: DocRow[];
  /** Phrase(s) sous le tableau. */
  note?: string | null;
  /** Paragraphes de texte avant le tableau (courrier). */
  paragraphs?: string[];
  /** Tableaux supplémentaires sous le premier (ex. historique). */
  sections?: { title: string; rows: DocRow[] }[];
  /** Mention en bas de page (ex. « Modèle à faire valider »). */
  footer?: string | null;
  signatures?: DocSignature[];
};

/** Mise en page commune des petits documents (avenant, reçus) : en-tête de l'agence, tableau, mentions, signatures. */
export function buildDocumentHtml(input: DocInput): string {
  const e = escapeHtml;
  const a = input.agency;
  const logo = input.logoDataUri && /^data:image\/(png|jpeg);base64,/.test(input.logoDataUri) ? `<img class="logo" src="${input.logoDataUri}" />` : '';
  const agencyLines = [a.raisonSociale && a.raisonSociale !== a.nom ? a.raisonSociale : null, [a.adresse, a.ville].filter(Boolean).join(', ') || null, a.telephone, a.email].filter(Boolean) as string[];
  const rows = input.rows.map((r) => `<tr><td class="l">${e(r.label)}</td><td class="v${r.strong ? ' s' : ''}">${e(r.value)}</td></tr>`).join('');
  const sigs = (input.signatures ?? [])
    .map((s) => `<div class="sig"><div class="sl">${e(s.label)}</div><div class="sb">${s.signature ? signatureToSvg(s.signature, 56) : ''}</div><div class="sc">${e(s.caption)}</div></div>`)
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8" /><style>
  @page { size: ${PRINT_SIZE.width}px ${PRINT_SIZE.height}px; margin: 0; }
  body { font-family: Helvetica, Arial, sans-serif; color: #202527; margin: 36px; font-size: 13px; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #202527; padding-bottom: 12px; }
  .logo { max-height: 56px; max-width: 160px; }
  .ag { text-align: right; font-size: 11px; color: #4A5153; line-height: 1.5; }
  .ag b { font-size: 14px; color: #202527; }
  h1 { font-size: 20px; margin: 22px 0 4px; }
  h2 { font-size: 14px; margin: 22px 0 6px; }
  .ref { color: #5E6466; font-size: 12px; margin-bottom: 14px; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 8px 0; border-bottom: 1px solid #E2E4E5; vertical-align: top; }
  td.l { color: #5E6466; width: 42%; }
  td.v { font-weight: 600; text-align: right; }
  td.s { font-size: 16px; font-weight: 800; }
  .note { margin-top: 16px; font-size: 12px; line-height: 1.5; color: #4A5153; }
  .p { margin: 0 0 12px; line-height: 1.55; font-size: 13px; }
  .foot { position: fixed; bottom: 22px; left: 36px; right: 36px; text-align: center; font-size: 11px; font-weight: 700; color: #A8431A; border-top: 1px solid #E2E4E5; padding-top: 8px; }
  .sigs { margin-top: 28px; display: flex; gap: 16px; justify-content: space-between; page-break-inside: avoid; }
  .sig { flex: 1; border: 1px solid #C9CDCF; border-radius: 8px; padding: 8px; min-height: 96px; }
  .sl { font-size: 11px; font-weight: 700; color: #5E6466; }
  .sb { height: 56px; }
  .sc { font-size: 10px; color: #5E6466; }
  </style></head><body>
  <div class="head"><div>${logo}</div><div class="ag"><b>${e(a.nom)}</b><br />${agencyLines.map(e).join('<br />')}</div></div>
  <h1>${e(input.title)}</h1>
  <div class="ref">${e(input.reference)} · ${e(input.dateLabel)}</div>
  ${(input.paragraphs ?? []).map((p) => `<p class="p">${e(p)}</p>`).join('')}
  <table>${rows}</table>
  ${(input.sections ?? []).map((sec) => `<h2>${e(sec.title)}</h2><table>${sec.rows.map((r) => `<tr><td class="l">${e(r.label)}</td><td class="v">${e(r.value)}</td></tr>`).join('')}</table>`).join('')}
  ${input.note ? `<div class="note">${e(input.note)}</div>` : ''}
  ${sigs ? `<div class="sigs">${sigs}</div>` : ''}
  ${input.footer ? `<div class="foot">${e(input.footer)}</div>` : ''}
  </body></html>`;
}
