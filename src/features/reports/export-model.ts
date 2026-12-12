/** Logique pure de l'export des contrats (écran Rapports) : genres de PDF, durée maximale, messages d'erreur. */
import type { DateRange } from '@/features/rentals/tickets/date-range';

export type ExportKind = 'contracts' | 'avenants' | 'receipts';
export const EXPORT_KINDS: ExportKind[] = ['contracts', 'avenants', 'receipts'];
/** Contrats cochés par défaut ; avenants et reçus au choix. */
export const DEFAULT_KINDS: Record<ExportKind, boolean> = { contracts: true, avenants: false, receipts: false };

export const MAX_MONTHS = 3;

/** Plus de 3 mois ? Même règle que le serveur (« du » + 3 mois). */
export function exceedsMaxRange(range: Pick<DateRange, 'from' | 'to'>): boolean {
  const limit = new Date(range.from.getFullYear(), range.from.getMonth() + MAX_MONTHS, range.from.getDate(), range.from.getHours(), range.from.getMinutes());
  return range.to.getTime() > limit.getTime();
}

export const selectedKinds = (picked: Record<ExportKind, boolean>): ExportKind[] => EXPORT_KINDS.filter((k) => picked[k]);

const KNOWN_ERRORS = ['export_forbidden', 'range_too_long', 'range_invalid', 'kinds_invalid', 'nothing_to_export', 'export_too_large', 'function_not_deployed', 'network', 'not_authenticated', 'export_failed'];

/** Clé de traduction du message à montrer : la cause exacte, jamais « réessayez » à l'aveugle. */
export function exportErrorKey(code: string): string {
  return `rapports.export.errors.${KNOWN_ERRORS.includes(code) ? code : 'unknown'}`;
}
