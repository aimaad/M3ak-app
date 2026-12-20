/** Dossier « à clôturer » : une location dont la voiture est déjà rendue, mais dont il reste à régler la retenue, la caution ou le paiement. Logique pure. */

export type ClosureItemKey = 'retenue' | 'caution' | 'paiement';
export type ClosureItem = { key: ClosureItemKey; done: boolean };

export type ClosureInput = {
  /** Une retenue existe et n'est pas encore validée. */
  settlementPending: boolean;
  /** Caution encore bloquée (rien n'a été rendu ni retenu) : même règle que le serveur. */
  depositHeld: boolean;
  /** Reste à encaisser (0 si tout est payé ou si les montants sont masqués). */
  balance: number;
};

export function closureChecklist(input: ClosureInput): ClosureItem[] {
  return [
    { key: 'retenue', done: !input.settlementPending },
    { key: 'caution', done: !input.depositHeld },
    { key: 'paiement', done: !(input.balance > 0) },
  ];
}

export const closureDone = (items: ClosureItem[]): boolean => items.every((i) => i.done);

/** Où mène le bouton principal : la retenue et la caution se règlent sur l'écran de retenue ; sinon le paiement se fait dans la fiche. */
export function closureTarget(items: ClosureItem[]): 'retenue' | 'paiement' | null {
  if (items.some((i) => (i.key === 'retenue' || i.key === 'caution') && !i.done)) return 'retenue';
  return items.some((i) => i.key === 'paiement' && !i.done) ? 'paiement' : null;
}

/** Découpe une liste en pages (la page est ramenée entre 1 et le nombre de pages). */
export function paginate<T>(rows: T[], page: number, size: number): { rows: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const p = Math.min(pages, Math.max(1, Math.floor(page) || 1));
  return { rows: rows.slice((p - 1) * size, p * size), page: p, pages };
}
