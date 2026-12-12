import type { DocAgency, DocInput } from '@/features/documents/doc-html';

import type { LateAmounts, LateMode } from './model';

const TZ = 'Africa/Casablanca';
/** Dates du courrier : heure du Maroc, et c'est écrit. */
const day = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ });
const dayTime = (iso: string) => `${day(iso)} à ${new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: TZ })} (heure du Maroc)`;
const mad = (n: number) => `${Math.round(n).toLocaleString('fr-FR').replace(/[\u00a0\u202f]/g, ' ')} MAD`;

export const NOTICE_UNREVIEWED = 'Modèle à faire valider par l’agence';

/** Ce que le serveur renvoie pour une mise en demeure (`issue_late_notice`). Rien d'autre n'entre dans le texte. */
export type NoticeFacts = { noticeId: string; numero: string; issuedAt: string; reviewed: boolean };

export type NoticeInput = NoticeFacts & {
  agency: DocAgency; logoDataUri?: string | null;
  customerName: string; rentalNumero: string; vehicleLabel: string; plate: string;
  dueAt: string; daysLate: number; mode: LateMode; amounts: LateAmounts; contractSignedAt: string | null;
};

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** Texte du courrier : des faits (dates, montants, références), sans menace ni mention de sanction. Français pour cette version. */
export function noticeParagraphs(i: NoticeInput): string[] {
  // Sans contrat signé, on ne parle pas de « contrat » : seule la location (sa référence) est un fait du dossier.
  const basis = i.contractSignedAt ? `le contrat de location n° ${i.rentalNumero}, signé le ${day(i.contractSignedAt)}` : `la location n° ${i.rentalNumero}`;
  const parts: string[] = [
    `Madame, Monsieur ${i.customerName},`,
    `Selon ${basis}, le véhicule ${i.vehicleLabel} (${i.plate}) devait être restitué à l’agence le ${dayTime(i.dueAt)}. À la date de ce courrier, le véhicule n’a pas été restitué : ${plural(i.daysLate, 'jour de retard entamé', 'jours de retard entamés')}.`,
    'Nous vous demandons de restituer le véhicule à l’agence dans les meilleurs délais, ou de prendre contact avec elle pour convenir d’une prolongation de la location.',
  ];
  const lines: string[] = [];
  if (i.amounts.balance > 0) lines.push(`reste à payer au titre de la location : ${mad(i.amounts.balance)}`);
  if (i.mode !== 'none' && i.amounts.fee > 0) lines.push(`frais de retard à ce jour : ${mad(i.amounts.fee)}, calculés selon le tarif de l’agence`);
  if (lines.length > 0) parts.push(`À ce jour, ${lines.join(' ; ')}. Le montant définitif sera arrêté à la clôture de la location.`);
  return parts;
}

export function noticeDocument(i: NoticeInput): DocInput {
  const showFee = i.mode !== 'none' && i.amounts.fee > 0;
  return {
    title: 'Mise en demeure de restituer le véhicule', reference: i.numero, dateLabel: `Établie le ${dayTime(i.issuedAt)}`,
    agency: i.agency, logoDataUri: i.logoDataUri,
    paragraphs: noticeParagraphs(i),
    rows: [
      { label: 'Location', value: i.rentalNumero },
      { label: 'Client', value: i.customerName },
      { label: 'Véhicule', value: `${i.vehicleLabel} · ${i.plate}` },
      { label: 'Retour prévu le', value: dayTime(i.dueAt) },
      { label: 'Retard constaté', value: plural(i.daysLate, 'jour entamé', 'jours entamés') },
      ...(i.amounts.balance > 0 ? [{ label: 'Reste à payer (location)', value: mad(i.amounts.balance) }] : []),
      ...(showFee ? [{ label: 'Frais de retard', value: mad(i.amounts.fee) }] : []),
      { label: 'Total dû à ce jour', value: mad(i.mode === 'none' ? i.amounts.balance : i.amounts.totalDue), strong: true },
    ],
    note: 'L’heure et la date de ce document sont celles du serveur. Il est conservé avec le dossier de la location.',
    footer: i.reviewed ? null : NOTICE_UNREVIEWED,
  };
}

/** Exemple affiché dans Réglages pour que le propriétaire relise le modèle. */
export function sampleNoticeParagraphs(): string[] {
  return noticeParagraphs({
    noticeId: 'x', numero: 'MED-RES-2026-00001-1', issuedAt: '2026-10-20T10:00:00Z', reviewed: false, agency: { nom: 'Agence' },
    customerName: 'Prénom Nom', rentalNumero: 'RES-2026-00001', vehicleLabel: 'Dacia Logan', plate: '8921 | ب | 14',
    dueAt: '2026-10-15T10:00:00Z', daysLate: 5, mode: 'daily', contractSignedAt: '2026-10-11T09:00:00Z',
    amounts: { fee: 1500, daily: 300, perHour: 0, days: 4, rentalTotal: 1200, paid: 0, balance: 1200, totalDue: 2700, deposit: 3000, coverage: 100 },
  });
}
