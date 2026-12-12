import type { DocAgency, DocInput } from '@/features/documents/doc-html';
import fr from '@/i18n/locales/fr.json';

import type { LateAmounts, LateMode, HistoryItem } from './model';

const TZ = 'Africa/Casablanca';
const stamp = (iso: string) => `${new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ })} à ${new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: TZ })}`;
const mad = (n: number) => `${Math.round(n).toLocaleString('fr-FR').replace(/[  ]/g, ' ')} MAD`;
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

type Dict = Record<string, unknown>;
const late = (fr as unknown as { locations: { late: Dict } }).locations.late as { history: Dict; ladder: { result: Dict }; fuel: Dict };
const fill = (text: string, params: Record<string, string | number>) => text.replace(/\{\{(\w+)\}\}/g, (_, k) => String(params[k] ?? ''));

/** Une ligne de l'historique des relances, en français (le PDF du dossier est en français). */
export function historyLine(item: HistoryItem): { when: string; what: string } {
  const result = typeof item.params.result === 'string' && item.params.result ? String((late.ladder.result as Dict)[item.params.result] ?? '') : '';
  const fuel = typeof item.params.fuel === 'string' && item.params.fuel ? String((late.fuel as Dict)[item.params.fuel] ?? '') : '';
  const template = String((late.history as Dict)[item.key] ?? item.key);
  const what = fill(template, { ...item.params, result, fuel });
  const by = item.by ? ` — par ${item.by}` : item.key === 'overdue' ? ' — automatique' : '';
  return { when: stamp(item.at), what: `${what}${by}` };
}

export type CoverInput = {
  numero: string; issuedAt: string; agency: DocAgency; logoDataUri?: string | null;
  customerName: string; rentalNumero: string; vehicleLabel: string; plate: string;
  dueAt: string; daysLate: number; mode: LateMode; amounts: LateAmounts; history: HistoryItem[];
};

/** Page de garde + historique des relances : des faits tirés du dossier, sans qualification juridique. */
export function coverDocument(i: CoverInput): DocInput {
  const showFee = i.mode !== 'none' && i.amounts.fee > 0;
  return {
    title: 'Dossier de non-restitution', reference: i.numero, dateLabel: `Préparé le ${stamp(i.issuedAt)} (heure du Maroc)`,
    agency: i.agency, logoDataUri: i.logoDataUri,
    paragraphs: [
      `Ce dossier rassemble les pièces de la location ${i.rentalNumero} : le véhicule ${i.vehicleLabel} (${i.plate}) loué à ${i.customerName} devait être restitué le ${stamp(i.dueAt)} et ne l’était pas à la date de préparation (${plural(i.daysLate, 'jour de retard entamé', 'jours de retard entamés')}).`,
      'Les fichiers qui suivent sont les originaux conservés par l’agence, copiés sans modification. Le sommaire indique, pour chacun, son empreinte numérique.',
    ],
    rows: [
      { label: 'Location', value: i.rentalNumero },
      { label: 'Client', value: i.customerName },
      { label: 'Véhicule', value: `${i.vehicleLabel} · ${i.plate}` },
      { label: 'Retour prévu le', value: stamp(i.dueAt) },
      { label: 'Retard constaté', value: plural(i.daysLate, 'jour entamé', 'jours entamés') },
      ...(i.amounts.balance > 0 ? [{ label: 'Reste à payer (location)', value: mad(i.amounts.balance) }] : []),
      ...(showFee ? [{ label: 'Frais de retard', value: mad(i.amounts.fee) }] : []),
      { label: 'Total dû à ce jour', value: mad(i.mode === 'none' ? i.amounts.balance : i.amounts.totalDue), strong: true },
      ...(i.amounts.deposit > 0 ? [{ label: 'Caution bloquée', value: mad(i.amounts.deposit) }] : []),
    ],
    sections: [{ title: 'Relances et historique (heure du Maroc)', rows: i.history.map((h) => { const l = historyLine(h); return { label: l.when, value: l.what }; }) }],
    note: 'Heures et dates : celles du serveur, à l’heure du Maroc.',
  };
}
