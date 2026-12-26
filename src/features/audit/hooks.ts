import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { countAuditEntries, getActivitySummary, listAuditEntries, type AuditQuery } from './api';
import { auditRange, isAuditRangeValid, type AuditFilters } from './types';

export const AUDIT_PAGE_SIZE = 20;

/** Convertit les filtres de l'écran en requête ; `from` est calculé une fois par rendu de filtre. */
export function toAuditQuery(agencyId: string, filters: AuditFilters, now: Date = new Date()): AuditQuery {
  const { from, to } = auditRange(filters, now);
  return { agencyId, from, to, actorId: filters.actorId, category: filters.category };
}

/** Une page du journal (numérotée à partir de 0) et le nombre total de lignes de la sélection. */
export function useAuditPage(agencyId: string | undefined, filters: AuditFilters, page: number) {
  return useQuery({
    queryKey: ['audit-page', agencyId, filters, page],
    enabled: !!agencyId && isAuditRangeValid(filters),
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const query = toAuditQuery(agencyId as string, filters);
      const [entries, total] = await Promise.all([listAuditEntries(query, page * AUDIT_PAGE_SIZE, AUDIT_PAGE_SIZE), countAuditEntries(query)]);
      return { entries, total };
    },
  });
}

export function useActivitySummary(agencyId: string | undefined, filters: AuditFilters) {
  return useQuery({
    queryKey: ['audit-summary', agencyId, filters.granularity, filters.offset, filters.customFrom, filters.customTo],
    enabled: !!agencyId && isAuditRangeValid(filters),
    queryFn: () => {
      const { from, to } = auditRange(filters);
      return getActivitySummary(agencyId as string, from, to);
    },
  });
}
