import type { AccessorySelection } from '../accessories-logic';
import type { RentalDriversSelection } from '../rental-drivers';
import { addDays, localDay } from './day-availability';

/** Les 4 étapes de « Nouvelle réservation ». Le conducteur est dans « client », le prix, l'acompte et la caution dans « confirmer ». */
export type BookingStep = 'dates' | 'voiture' | 'client' | 'confirmer';
export const BOOKING_STEPS: BookingStep[] = ['dates', 'voiture', 'client', 'confirmer'];

/** Remise ou frais : un montant (en MAD) et son motif. Le serveur ne stocke qu'une remise et une ligne de frais par réservation. */
export type PriceLine = { montant: number; libelle: string };

export type QuickRange = 'today' | 'tomorrow' | 'weekend' | 'week' | 'month';
export const QUICK_RANGES: QuickRange[] = ['today', 'tomorrow', 'weekend', 'week', 'month'];

export const DEPARTURE_HOURS = ['08:00', '09:00', '10:00', '11:00', '14:00', '16:00', '18:00'];
export const DEFAULT_DEPARTURE_HOUR = '09:00';
export const DEFAULT_RETURN_HOUR = '18:00';
export const DEFAULT_CAUTION = 2000;
export const CAUTION_STEP = 500;
export const DEPOSIT_CHOICES = [0, 0.3, 0.5, 1] as const;
export type DepositRatio = (typeof DEPOSIT_CHOICES)[number];

export type BookingDraft = {
  start: string | null;
  end: string | null;
  quick: QuickRange | null;
  heureDepart: string;
  heureRetour: string;
  delivery: boolean;
  adresse: string;
  vehicleId: string | null;
  customerId: string | null;
  drivers: RentalDriversSelection;
  remise: PriceLine | null;
  frais: PriceLine | null;
  /** Accessoires loués (quantités) ; le prix est calculé par le serveur. */
  accessories: AccessorySelection;
  acompteRatio: DepositRatio;
  caution: number;
  cautionMode: 'carte' | 'especes';
  notes: string;
};

export function initialDraft(prefill: { date?: string | null; endDate?: string | null } = {}, today: Date = new Date()): BookingDraft {
  const prefilled = !!prefill.date && /^\d{4}-\d{2}-\d{2}$/.test(prefill.date);
  const base = quickRange('tomorrow', today);
  // « endDate » (venu du chat ou de la fiche véhicule) : période déjà choisie, jamais avant le départ.
  const prefilledEnd = prefilled && !!prefill.endDate && /^\d{4}-\d{2}-\d{2}$/.test(prefill.endDate) && prefill.endDate >= (prefill.date as string) ? prefill.endDate : null;
  return {
    start: prefilled ? (prefill.date as string) : base.start,
    end: prefilled ? prefilledEnd : base.end,
    quick: prefilled ? null : 'tomorrow',
    heureDepart: DEFAULT_DEPARTURE_HOUR,
    heureRetour: DEFAULT_RETURN_HOUR,
    delivery: false,
    adresse: '',
    vehicleId: null,
    customerId: null,
    drivers: { principal: null, additional: [] },
    remise: null,
    frais: null,
    accessories: {},
    acompteRatio: 0,
    caution: DEFAULT_CAUTION,
    cautionMode: 'carte',
    notes: '',
  };
}

/** Raccourcis de dates calculés depuis aujourd'hui (le départ des raccourcis « demain », « semaine » et « mois » est demain). */
export function quickRange(key: QuickRange, today: Date = new Date()): { start: string; end: string } {
  const day = localDay(today);
  const tomorrow = addDays(day, 1);
  switch (key) {
    case 'today':
      return { start: day, end: tomorrow };
    case 'tomorrow':
      return { start: tomorrow, end: addDays(tomorrow, 1) };
    case 'weekend': {
      const weekday = today.getDay(); // 0 = dimanche … 6 = samedi
      const toSaturday = weekday === 6 ? 0 : weekday === 0 ? -1 : 6 - weekday;
      const saturday = addDays(day, toSaturday);
      return { start: weekday === 0 ? day : saturday, end: addDays(saturday, 2) };
    }
    case 'week':
      return { start: tomorrow, end: addDays(tomorrow, 7) };
    case 'month':
      return { start: tomorrow, end: addDays(tomorrow, 30) };
  }
}

export function toISO(day: string, time: string): string {
  return new Date(`${day}T${time}:00`).toISOString();
}

export type DatesProblem = 'pick_start' | 'pick_end' | 'order';

/** Ce qui manque pour valider l'étape « Dates », ou null si la période est correcte. */
export function datesProblem(draft: Pick<BookingDraft, 'start' | 'end' | 'heureDepart' | 'heureRetour'>): DatesProblem | null {
  if (!draft.start) return 'pick_start';
  if (!draft.end) return 'pick_end';
  return toISO(draft.end, draft.heureRetour) > toISO(draft.start, draft.heureDepart) ? null : 'order';
}

/** Montant de la remise en pourcentage du sous-total, arrondi au dirham. */
export function percentAmount(subtotal: number, percent: number): number {
  return Math.round((subtotal * percent) / 100);
}

/** Acompte proposé : part du total, arrondie à 10 MAD. */
export function depositAmount(total: number, ratio: DepositRatio): number {
  return Math.round((total * ratio) / 10) * 10;
}

/** Total affiché : prix de la période + frais − remise (jamais négatif). Le serveur recalcule et fige le vrai prix. */
export function displayTotal(base: number, draft: Pick<BookingDraft, 'remise' | 'frais'>): number {
  return Math.max(0, base + (draft.frais?.montant ?? 0) - (draft.remise?.montant ?? 0));
}

/**
 * « Enregistrer en attente » n'est proposé que si la base peut créer la réservation : dates, voiture et client choisis.
 * Sinon, quitter ne laisse que « Continuer » ou « Abandonner ».
 */
export function canSaveAsPending(draft: Pick<BookingDraft, 'start' | 'end' | 'heureDepart' | 'heureRetour' | 'vehicleId' | 'customerId'>): boolean {
  return datesProblem(draft) === null && !!draft.vehicleId && !!draft.customerId;
}

/** Adresse enregistrée pour la remise ET le retour (livraison) ; null pour « À l'agence ». */
export function placeFor(draft: Pick<BookingDraft, 'delivery' | 'adresse'>): string | null {
  return draft.delivery && draft.adresse.trim() ? draft.adresse.trim() : null;
}

/** Heure de départ proposée pour une location qui commence aujourd'hui : la première heure de la liste qui n'est pas passée (sinon la dernière). */
export function departureHourFrom(now: Date): string {
  const current = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return DEPARTURE_HOURS.find((h) => h >= current) ?? DEPARTURE_HOURS[DEPARTURE_HOURS.length - 1];
}

/** Heure locale (HH:MM) d'un instant : sert à reprendre l'heure de retour d'une location précédente. */
export function localTime(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
