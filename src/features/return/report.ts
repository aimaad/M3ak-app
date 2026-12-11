// Rapport de retour envoyé au client : page HTML → PDF (photos avant/après, lignes de retenue, signatures). Fonction PURE : tous les textes
// arrivent déjà traduits, tout est échappé, seules des adresses http(s) sont acceptées pour les images.
import { displayCase } from '@/features/vehicles/detail/names';
import { isolatePlate } from '@/features/vehicles/plate-bidi';

export type ReportLabels = {
  title: string; vehicle: string; customer: string; rental: string; period: string; damages: string; lines: string; retained: string; returned: string; due: string;
  before: string; after: string; signedBy: string; noLines: string; kmLabel: string; fuelLabel: string; generatedAt: string; sealNote: string;
};
export type ReportDamage = { title: string; severity: string; beforeUrl: string | null; beforeAt: string | null; afterUrl: string | null; afterAt: string | null };
export type ReportLine = { title: string; basis: string; amount: string; enabled: boolean };
export type ReportInput = {
  rtl: boolean; agencyName: string; vehicle: string; plate: string; customer: string; rentalNumber: string; period: string;
  damages: ReportDamage[]; lines: ReportLine[]; retained: string; returned: string; due: string | null; km: string; fuel: string;
  clientSigned: string | null; generatedAt: string; labels: ReportLabels;
};

export const escapeHtml = (value: string): string => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const safeUrl = (url: string | null): string | null => (url && /^https:\/\/[^\s"'<>]+$/.test(url) ? url : null);

export function buildReportHtml(r: ReportInput): string {
  const e = escapeHtml;
  const l = r.labels;
  const img = (url: string | null, caption: string | null, label: string) => {
    const u = safeUrl(url);
    return `<div class="ph">${u ? `<img src="${e(u)}" />` : '<div class="none">—</div>'}<div class="cap">${e(label)}${caption ? ` · ${e(caption)}` : ''}</div></div>`;
  };
  const damages = r.damages.map((d) => `<div class="card"><div class="t">${e(d.title)} · ${e(d.severity)}</div><div class="row">${img(d.beforeUrl, d.beforeAt, l.before)}${img(d.afterUrl, d.afterAt, l.after)}</div></div>`).join('');
  const lines = r.lines.filter((x) => x.enabled).map((x) => `<tr><td><b>${e(x.title)}</b><div class="b">${e(x.basis)}</div></td><td class="a">${e(x.amount)}</td></tr>`).join('');
  return `<!doctype html><html dir="${r.rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8" /><style>
body{font-family:-apple-system,Helvetica,Arial,sans-serif;color:#202527;margin:28px;font-size:13px}
h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:22px 0 8px}.m{color:#5E6466}
.card{border:1px solid #E2E4E5;border-radius:10px;padding:10px;margin-bottom:10px;page-break-inside:avoid}.t{font-weight:700;margin-bottom:6px}
.row{display:flex;gap:8px}.ph{flex:1}.ph img{width:100%;border-radius:8px}.none{height:90px;background:#F6F6F5;border-radius:8px;text-align:center;line-height:90px}.cap{font-size:11px;color:#5E6466;margin-top:3px}
table{width:100%;border-collapse:collapse}td{padding:8px 0;border-bottom:1px solid #E2E4E5;vertical-align:top}.a{text-align:end;white-space:nowrap}.b{font-size:11px;color:#5E6466}
.tot{display:flex;justify-content:space-between;margin-top:10px;font-weight:700}.foot{margin-top:26px;font-size:11px;color:#5E6466}
</style></head><body>
<h1>${e(l.title)}</h1><div class="m">${e(r.agencyName)} · ${e(l.rental)} ${e(r.rentalNumber)}</div>
<div>${e(l.vehicle)} : ${e(displayCase(r.vehicle))} (${e(isolatePlate(r.plate))})</div><div>${e(l.customer)} : ${e(r.customer)}</div><div>${e(l.period)} : ${e(r.period)}</div>
<div>${e(l.kmLabel)} : ${e(r.km)} · ${e(l.fuelLabel)} : ${e(r.fuel)}</div>
${damages ? `<h2>${e(l.damages)}</h2>${damages}` : ''}
<h2>${e(l.lines)}</h2>${lines ? `<table>${lines}</table>` : `<div class="m">${e(l.noLines)}</div>`}
<div class="tot"><span>${e(l.retained)}</span><span>${e(r.retained)}</span></div>
<div class="tot"><span>${e(l.returned)}</span><span>${e(r.returned)}</span></div>
${r.due ? `<div class="tot"><span>${e(l.due)}</span><span>${e(r.due)}</span></div>` : ''}
<div class="foot">${r.clientSigned ? `${e(l.signedBy)} : ${e(r.customer)} · ${e(r.clientSigned)}<br/>` : ''}${e(l.generatedAt)} ${e(r.generatedAt)}<br/>${e(l.sealNote)}</div>
</body></html>`;
}
