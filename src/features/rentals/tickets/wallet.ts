/**
 * Logique pure de la liste « portefeuille de billets » : tuiles de filtre, piles, information clé du billet fermé,
 * anneau de statut, pastilles du billet ouvert, bouton principal. Aucun montant n'est calculé ici : tout vient du serveur
 * (déjà masqué sans le droit de voir les montants) ; le statut vient de `rental_display_status`.
 */
import type { RentalFocus } from '@/features/dashboard/kpis';

import { contractToSign, kindOf, progressOf, type ListFilter, type TicketKind, type TicketRow } from './model';

// ---------------------------------------------------------------- tuiles et piles
export type Tile = 'retard' | 'cloturer' | 'route' | 'venir' | 'termine' | 'toutes';
/** Ordre de la grille 3 × 2. */
export const TILES: Tile[] = ['retard', 'cloturer', 'route', 'venir', 'termine', 'toutes'];

export type PileId = 'traiter' | 'route' | 'venir' | 'termine' | 'annulee';
export type Pile = { id: PileId; filter: ListFilter };

export const PILE_CAP = 4;
export const TERMINATED_PAGE = 10;
/** Taille maximale d'une page serveur (« Voir les N » charge tout, dans cette limite). */
export const PILE_MAX = 50;

/** Piles affichées pour une tuile : « Toutes » = les 4 piles ; une tuile = sa pile seulement. */
export function pilesOf(tile: Tile): Pile[] {
  switch (tile) {
    case 'toutes': return [{ id: 'traiter', filter: 'traiter' }, { id: 'route', filter: 'route' }, { id: 'venir', filter: 'venir' }, { id: 'termine', filter: 'termine' }];
    case 'retard': return [{ id: 'traiter', filter: 'retard' }];
    case 'cloturer': return [{ id: 'traiter', filter: 'cloturer' }];
    case 'route': return [{ id: 'route', filter: 'route' }];
    case 'venir': return [{ id: 'venir', filter: 'venir' }];
    case 'termine': return [{ id: 'termine', filter: 'termine' }];
  }
}

/** Toucher une tuile : elle s'active ; toucher la tuile déjà active (sauf « Toutes ») revient à « Toutes ». */
export function pickTile(current: Tile, picked: Tile): Tile {
  return current === picked && picked !== 'toutes' ? 'toutes' : picked;
}

/** Tuile ouverte par un chiffre de l'accueil (?focus=…). Le détail (période) reste filtré par le serveur. */
export function tileOfFocus(focus: RentalFocus | null | undefined): Tile {
  switch (focus) {
    case 'active': case 'returns': return 'route';
    case 'departures': case 'upcoming': case 'pending': return 'venir';
    default: return 'toutes';
  }
}

/** Nombres de la tuile (un seul appel serveur) : « toutes » ne compte pas les annulées. */
export function tileCount(tile: Tile, counts: { retard: number; cloturer: number; route: number; venir: number; termine: number; toutes: number }): number {
  return counts[tile];
}

// ---------------------------------------------------------------- anneau de statut
export type RingStyle = 'solid' | 'full' | 'progress' | 'empty';
export type Ring = { style: RingStyle; ratio: number; glyph: string };

/** Anneau (40 px) : disque plein pour un retard, anneau complet orange (à clôturer) ou graphite (terminée), avancement pour la route, vide à venir. */
export function ringOf(row: TicketRow, nowMs: number): Ring {
  switch (kindOf(row.displayStatus)) {
    case 'late': return { style: 'solid', ratio: 1, glyph: '!' };
    case 'close': return { style: 'full', ratio: 1, glyph: '✓' };
    case 'today': case 'run': return { style: 'progress', ratio: progressOf(row, nowMs) / 100, glyph: '→' };
    case 'next': return { style: 'empty', ratio: 0, glyph: '◷' };
    case 'done': return { style: 'full', ratio: 1, glyph: '✓' };
    // Rond barré : le trait est dessiné par le billet, pas de symbole au centre.
    case 'cancelled': return { style: 'empty', ratio: 0, glyph: '' };
  }
}

/** Urgence : orange BIBIP (retard et à clôturer). */
export const isUrgent = (kind: TicketKind) => kind === 'late' || kind === 'close';

// ---------------------------------------------------------------- information clé (à droite du billet fermé)
export type KeyInfo =
  | { mode: 'countdown'; seconds: number; small: 'beforeReturn' }
  | { mode: 'text'; big: string; bigKey?: undefined; small: 'late' | 'remaining' | 'contractToSign' | 'contractSigned' | 'madRetained' | 'noRetention' | 'retentionApplied' | 'cancelled' | 'closedFile' }
  | { mode: 'key'; bigKey: 'retention' | 'deposit' | 'payment'; big?: undefined; small: 'toValidate' | 'toReturn' | 'toCollect' };

const DAY = 86_400_000;

/** Retard : jours entiers ; moins d'un jour : heures ; moins d'une heure : minutes. */
export function lateLabel(endIso: string, nowMs: number): string {
  const ms = Math.max(0, nowMs - Date.parse(endIso));
  if (ms >= DAY) return `${Math.floor(ms / DAY)} j`;
  if (ms >= 3_600_000) return `${Math.floor(ms / 3_600_000)} h`;
  return `${Math.max(1, Math.floor(ms / 60_000))} min`;
}

/** Nombre de jours calendaires (heure du téléphone) entre aujourd'hui et le départ : « J-2 ». */
export function daysUntil(startIso: string, nowMs: number): number {
  const a = new Date(nowMs);
  const b = new Date(startIso);
  const da = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const db = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.max(0, Math.round((db - da) / DAY));
}

export function keyInfo(row: TicketRow, nowMs: number): KeyInfo {
  const kind = kindOf(row.displayStatus);
  const end = Date.parse(row.end);
  switch (kind) {
    case 'late': return { mode: 'text', big: lateLabel(row.end, nowMs), small: 'late' };
    case 'close':
      if (row.closureReason === 'caution') return { mode: 'key', bigKey: 'deposit', small: 'toReturn' };
      if (row.closureReason === 'paiement') return { mode: 'key', bigKey: 'payment', small: 'toCollect' };
      return { mode: 'key', bigKey: 'retention', small: 'toValidate' };
    case 'today': case 'run': {
      const left = end - nowMs;
      if (left < DAY) return { mode: 'countdown', seconds: Math.max(0, Math.floor(left / 1000)), small: 'beforeReturn' };
      return { mode: 'text', big: `${Math.max(1, Math.ceil(left / DAY))} j`, small: 'remaining' };
    }
    case 'next': return { mode: 'text', big: `J-${daysUntil(row.start, nowMs)}`, small: contractToSign(row) ? 'contractToSign' : 'contractSigned' };
    case 'done':
      if (row.retained !== null && row.retained > 0 && row.amountsVisible) return { mode: 'text', big: String(Math.round(row.retained)), small: 'madRetained' };
      if (row.depositStatus === 'retenue' || row.depositStatus === 'partiellement_retenue') return { mode: 'text', big: '✓', small: 'retentionApplied' };
      return { mode: 'text', big: '✓', small: row.depositStatus === 'restituee' ? 'noRetention' : 'closedFile' };
    case 'cancelled': return { mode: 'text', big: '—', small: 'cancelled' };
  }
}

/** Seul le compte à rebours HH:MM:SS (retour dans moins de 24 h) a besoin d'une horloge à la seconde ; le point du retard aussi. */
export function needsSecondTick(row: TicketRow, nowMs: number): boolean {
  const kind = kindOf(row.displayStatus);
  return kind === 'late' || ((kind === 'run' || kind === 'today') && Date.parse(row.end) - nowMs < DAY);
}

export function hms(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(Math.floor(sec / 3600))}:${two(Math.floor(sec / 60) % 60)}:${two(sec % 60)}`;
}

// ---------------------------------------------------------------- pastilles du billet ouvert (2 ou 3)
export type Chip = { key: string; params?: Record<string, number | string> };
const MAX_CHIPS = 3;

const money = (n: number | null): number | null => (n === null || !(n > 0) ? null : Math.round(n));

/** Pastilles selon les données réelles. Un montant n'apparaît qu'avec le droit de voir les montants ; sans lui : version sans chiffre, ou rien. */
export function chipsOf(row: TicketRow): Chip[] {
  const kind = kindOf(row.displayStatus);
  const out: Chip[] = [];
  const seeing = row.amountsVisible;
  const deposit = seeing ? money(row.caution) : null;
  const depositChip = (blocked: boolean): Chip | null => {
    if (deposit !== null) return { key: blocked ? 'depositBlocked' : 'deposit', params: { amount: deposit } };
    if (!seeing && row.depositStatus === 'bloquee') return { key: 'depositBlockedHidden' };
    return null;
  };
  const paymentChip = (): Chip | null => {
    if (row.paymentStatus === 'paye') return { key: 'paid' };
    const balance = seeing ? money(row.balanceDue) : null;
    if (balance !== null) return { key: 'balance', params: { amount: balance } };
    return { key: 'balanceHidden' };
  };
  const push = (c: Chip | null) => { if (c) out.push(c); };
  switch (kind) {
    case 'late': case 'today': case 'run':
      push({ key: contractToSign(row) ? 'contractToSign' : 'contractSigned' });
      push(paymentChip());
      push(depositChip(true));
      break;
    case 'close': {
      const proposed = seeing ? money(row.retentionProposed) : null;
      if (proposed !== null) push({ key: 'retentionProposed', params: { amount: proposed } });
      else if (row.closureReason === 'retenue') push({ key: 'retentionToValidate' });
      if (row.closureReason === 'paiement') push(paymentChip());
      push(depositChip(false));
      break;
    }
    case 'next': {
      push({ key: contractToSign(row) ? 'contractToSign' : 'contractSigned' });
      const advance = seeing ? money(row.advance) : null;
      if (advance !== null) push({ key: 'advance', params: { amount: advance } });
      break;
    }
    case 'done': {
      if (row.returnedAt) push({ key: 'closedOn', params: { at: row.returnedAt } });
      if (row.depositStatus === 'restituee') push({ key: 'depositReturned' });
      const kept = seeing ? money(row.retained) : null;
      if (kept !== null) push({ key: 'retentionAmount', params: { amount: kept } });
      else if (row.depositStatus === 'retenue' || row.depositStatus === 'partiellement_retenue') push({ key: 'retentionApplied' });
      break;
    }
    case 'cancelled': break;
  }
  return out.slice(0, MAX_CHIPS);
}

// ---------------------------------------------------------------- bouton principal
export type WalletAction = { labelKey: 'callAndRemind' | 'validateAndClose' | 'prepareReturn' | 'openTicket' | 'prepareDeparture' | 'viewFile'; href: string; call: boolean };

/** Retour dans moins de 24 h → « Préparer le retour » ; à venir : le contrat s'il n'est pas signé, sinon l'inspection de départ. */
export function actionOf(row: TicketRow, nowMs: number): WalletAction {
  const fiche = `/locations/${row.id}`;
  switch (kindOf(row.displayStatus)) {
    case 'late': return { labelKey: 'callAndRemind', href: fiche, call: !!row.customerPhone };
    case 'close': return { labelKey: 'validateAndClose', href: `/retour/${row.id}/retenue`, call: false };
    case 'today': return { labelKey: 'prepareReturn', href: `/retour/${row.id}/etat`, call: false };
    case 'run': return Date.parse(row.end) - nowMs < DAY
      ? { labelKey: 'prepareReturn', href: `/retour/${row.id}/etat`, call: false }
      : { labelKey: 'openTicket', href: fiche, call: false };
    case 'next': return { labelKey: 'prepareDeparture', href: contractToSign(row) ? `/depart/${row.id}/documents` : `/locations/${row.id}/inspection-depart`, call: false };
    default: return { labelKey: 'viewFile', href: fiche, call: false };
  }
}
