import type { Rental } from '../types';

/** FAUX tant que l'annulation automatique n'est pas validée (la tâche planifiée est désactivée par la migration 0093) : aucun texte ne la promet. */
export const AUTO_RELEASE_ENABLED = false;
/** Délai (en heures) après lequel une réservation « en attente » sans suite est annulée automatiquement. Doit rester identique à la migration 0088. */
export const AUTO_RELEASE_HOURS = 24;
/** Une réservation en attente depuis plus longtemps que ça est signalée comme « à finaliser » dans la liste. */
export const STALE_AFTER_HOURS = 2;

export type PendingAge = { hours: number; stale: boolean; releaseInHours: number | null };

/**
 * Ancienneté d'une réservation « en attente de confirmation » (la voiture est bloquée tant qu'elle existe) : null pour tout autre statut.
 * `releaseInHours` = heures restantes avant l'annulation automatique ; null si un acompte est déjà encaissé (jamais annulée toute seule).
 */
export function pendingAge(rental: Pick<Rental, 'statut' | 'createdAt' | 'acomptePaye'>, now: Date = new Date()): PendingAge | null {
  if (rental.statut !== 'en_attente_confirmation' || !rental.createdAt) return null;
  const created = new Date(rental.createdAt).getTime();
  if (!Number.isFinite(created)) return null;
  const hours = Math.max(0, Math.floor((now.getTime() - created) / 3_600_000));
  return { hours, stale: hours >= STALE_AFTER_HOURS, releaseInHours: !AUTO_RELEASE_ENABLED || rental.acomptePaye > 0 ? null : Math.max(0, AUTO_RELEASE_HOURS - hours) };
}
