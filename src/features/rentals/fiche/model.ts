/** Logique pure de la fiche « billet de location » : statut affiché, jours, ligne d'infos, historique, paiement. Aucun calcul de prix ici. */
import { kindOf, type RentalDisplayStatus, type TicketKind, type TicketRow } from '@/features/rentals/tickets/model';
import type { Rental } from '@/features/rentals/types';

/** Statut AFFICHÉ : celui du serveur si on l'a, sinon déduit du statut stocké (anciennes données). */
export function displayStatusOf(rental: Pick<Rental, 'statut' | 'displayStatus'>): RentalDisplayStatus {
  if (rental.displayStatus) return rental.displayStatus;
  switch (rental.statut) {
    case 'en_cours': return 'sur_la_route';
    case 'terminee': return 'terminee';
    case 'annulee': return 'annulee';
    default: return 'a_venir';
  }
}

export type FichePill = TicketKind | 'pending';
export function pillOf(rental: Pick<Rental, 'statut' | 'displayStatus'>): FichePill {
  return rental.statut === 'en_attente_confirmation' ? 'pending' : kindOf(displayStatusOf(rental));
}

/** La location au format du billet de la liste : permet de réutiliser compte à rebours, barre et couleurs. */
export function rentalToTicketRow(rental: Rental, names: { customerName: string | null; customerPhone: string | null; vehicleLabel: string; plate: string }): TicketRow {
  return {
    id: rental.id, numero: rental.numero, displayStatus: displayStatusOf(rental),
    customerName: names.customerName, customerPhone: names.customerPhone, vehicleLabel: names.vehicleLabel, plate: names.plate,
    start: rental.dateDebutPrevue, end: rental.dateFinPrevue, departedAt: rental.dateDepartReel, returnedAt: rental.dateRetourReel,
    days: rental.dureeJours ?? Math.max(1, Math.ceil((Date.parse(rental.dateFinPrevue) - Date.parse(rental.dateDebutPrevue)) / 86_400_000)),
    contractStatus: null, depositStatus: null, caution: null, retained: null, amountsVisible: rental.amountsVisible !== false,
  };
}

export type DayCell = 'past' | 'today' | 'future';
/** Petite frise des jours (7 cases pour 7 jours) : passés, jour courant, à venir. Plafonnée à 14 cases. */
export function dayStrip(totalDays: number, currentDay: number | null): DayCell[] {
  const total = Math.min(14, Math.max(1, Math.round(totalDays)));
  return Array.from({ length: total }, (_, i) => {
    if (currentDay === null) return 'future';
    const d = i + 1;
    return d < currentDay ? 'past' : d === currentDay ? 'today' : 'future';
  });
}

export type HistoryEvent = { key: string; at: string; params: Record<string, string | number> };
export type HistoryInput = {
  createdAt: string;
  contractSignedAt: string | null;
  inspectionAt: string | null;
  inspectionPhotos: number | null;
  departedAt: string | null;
  kmDepart: number | null;
  returnedAt: string | null;
  closedAt: string | null;
  payments: { at: string; amount: number | null }[];
  cancelledAt: string | null;
};

/** Événements du plus récent au plus ancien ; les dates absentes ne donnent pas de ligne. */
export function historyEvents(input: HistoryInput): HistoryEvent[] {
  const out: HistoryEvent[] = [{ key: 'created', at: input.createdAt, params: {} }];
  if (input.contractSignedAt) out.push({ key: 'contractSigned', at: input.contractSignedAt, params: {} });
  if (input.inspectionAt) out.push({ key: 'inspectionValidated', at: input.inspectionAt, params: { photos: input.inspectionPhotos ?? 0 } });
  if (input.departedAt) out.push({ key: 'departed', at: input.departedAt, params: { km: input.kmDepart ?? 0 } });
  for (const p of input.payments) out.push({ key: p.amount === null ? 'paymentHidden' : 'payment', at: p.at, params: { amount: p.amount ?? 0 } });
  if (input.returnedAt) out.push({ key: 'returned', at: input.returnedAt, params: {} });
  if (input.closedAt) out.push({ key: 'closed', at: input.closedAt, params: {} });
  if (input.cancelledAt) out.push({ key: 'cancelled', at: input.cancelledAt, params: {} });
  return out.filter((e) => !Number.isNaN(Date.parse(e.at))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** Part payée du total (0–100), pour la barre de paiement. */
export function paidPercent(paid: number, total: number): number {
  return total > 0 ? Math.min(100, Math.max(0, Math.round((paid / total) * 100))) : 0;
}

export type PaymentState = 'paid' | 'due' | 'none';
export function paymentState(paid: number, total: number): PaymentState {
  if (total <= 0) return 'none';
  return paid >= total ? 'paid' : 'due';
}

/** Carburant en huitièmes (« 6/8 »), à partir des huitièmes de l'inspection ou d'un pourcentage ancien. */
export function fuelLabel(eighths: number | null | undefined, percent: number | null | undefined): string | null {
  if (typeof eighths === 'number') return `${eighths}/8`;
  if (typeof percent === 'number') return `${Math.round((percent / 100) * 8)}/8`;
  return null;
}

/** Peut-on prolonger ? Pas une location terminée ou annulée. */
export function canExtendRental(statut: Rental['statut']): boolean {
  return statut === 'en_attente_confirmation' || statut === 'confirmee' || statut === 'reservee' || statut === 'en_cours';
}
export function canCancelRental(statut: Rental['statut']): boolean {
  return statut === 'en_attente_confirmation' || statut === 'confirmee' || statut === 'reservee';
}
