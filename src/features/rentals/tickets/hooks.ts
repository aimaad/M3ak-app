import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { fetchTicketCounts, fetchTicketPage } from './api';
import type { ListFilter } from './model';

export const ticketCountsKey = ['rentals', 'ticket-counts'] as const;

export function useTicketCounts() {
  return useQuery({ queryKey: ticketCountsKey, queryFn: fetchTicketCounts });
}

export function useTicketPage(filter: ListFilter, page: number, range?: { from: string | null; to: string | null }) {
  return useQuery({ queryKey: ['rentals', 'ticket-page', filter, page, range?.from ?? null, range?.to ?? null], queryFn: () => fetchTicketPage(filter, page, range), placeholderData: keepPreviousData });
}

/** Horloge qui avance chaque seconde tant que `active` (écran visible) : pilote tous les compteurs à rebours d'un seul minuteur. */
export function useNowTicker(active: boolean, stepMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => setNow(Date.now()), stepMs);
    return () => clearInterval(timer);
  }, [active, stepMs]);
  return now;
}
