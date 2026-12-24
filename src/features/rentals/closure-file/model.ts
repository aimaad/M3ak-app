/** Clôture définitive d'un dossier : état renvoyé par le serveur (rental_closure_state) et règles d'affichage. Logique pure. */

export type RefundMethod = 'especes' | 'virement' | 'carte';
export type DueMethod = 'especes' | 'carte' | 'virement' | 'cheque';
export const REFUND_METHODS: RefundMethod[] = ['especes', 'virement', 'carte'];
export const DUE_METHODS: DueMethod[] = ['especes', 'carte', 'virement', 'cheque'];

export type ClosureState = {
  rentalStatus: string;
  canAct: boolean;
  hasSettlement: boolean;
  settlementValidated: boolean;
  refundNeeded: boolean;
  refundedAt: string | null;
  refundMethod: RefundMethod | null;
  refundedBy: string | null;
  dueNeeded: boolean;
  dueCollectedAt: string | null;
  dueMethod: DueMethod | null;
  balanceOk: boolean;
  closedAt: string | null;
  closedBy: string | null;
  /** Montants : null si la personne n'a pas le droit de les voir. */
  toReturn: number | null;
  dueAmount: number | null;
  balance: number | null;
};

export type ClosureStep = { key: 'retenue' | 'refund' | 'due' | 'balance'; applies: boolean; done: boolean };

export function closureSteps(s: ClosureState): ClosureStep[] {
  return [
    { key: 'retenue', applies: s.hasSettlement, done: s.settlementValidated },
    { key: 'refund', applies: s.settlementValidated && s.refundNeeded, done: !!s.refundedAt },
    { key: 'due', applies: s.settlementValidated && s.dueNeeded, done: !!s.dueCollectedAt },
    { key: 'balance', applies: !s.balanceOk, done: s.balanceOk },
  ];
}

/** Le bouton « Confirmer la clôture » n'est actif que quand chaque étape qui s'applique est faite. */
export function canConfirmClosure(s: ClosureState): boolean {
  return !s.closedAt && s.canAct && closureSteps(s).every((step) => !step.applies || step.done);
}

/** Étape suivante à régler (pour le message d'aide). */
export function nextOpenStep(s: ClosureState): ClosureStep['key'] | null {
  return closureSteps(s).find((step) => step.applies && !step.done)?.key ?? null;
}

export function parseClosureState(raw: unknown): ClosureState {
  const r = (raw ?? {}) as Record<string, unknown>;
  const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
  const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
  return {
    rentalStatus: String(r.rentalStatus ?? ''),
    canAct: r.canAct === true,
    hasSettlement: r.hasSettlement === true,
    settlementValidated: r.settlementValidated === true,
    refundNeeded: r.refundNeeded === true,
    refundedAt: str(r.refundedAt),
    refundMethod: str(r.refundMethod) as RefundMethod | null,
    refundedBy: str(r.refundedBy),
    dueNeeded: r.dueNeeded === true,
    dueCollectedAt: str(r.dueCollectedAt),
    dueMethod: str(r.dueMethod) as DueMethod | null,
    balanceOk: r.balanceOk !== false,
    closedAt: str(r.closedAt),
    closedBy: str(r.closedBy),
    toReturn: num(r.toReturn),
    dueAmount: num(r.dueAmount),
    balance: num(r.balance),
  };
}
