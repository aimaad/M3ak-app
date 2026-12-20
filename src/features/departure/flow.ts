// Parcours du départ : 3 écrans (Documents → État → Paiement et signature), puis « Remettre les clés ».
// Logique PURE (aucun accès réseau ni téléphone) : ce qui est fait, ce qui est verrouillé, pourquoi le bouton final est grisé,
// et ce que chaque rôle a le droit de VOIR (un employé ne voit jamais le total, la remise, les frais, ni les barèmes).
import { confirmationState, type DepartureCheck, type InspectionMode } from '@/features/rentals/departure-check';

export type Role = 'owner' | 'manager' | 'employee';
export const isManagerRole = (role: Role | null | undefined): boolean => role === 'owner' || role === 'manager';

export type DepartStepKey = 'documents' | 'etat' | 'signature';
export type StepStatus = 'done' | 'current' | 'locked';

/** État de l'inspection de départ de cette location, vu de l'écran. */
export type InspectionState =
  | { kind: 'none' }
  | { kind: 'draft' }
  | { kind: 'validated' }
  | { kind: 'signed' }
  | { kind: 'skipped'; hasReason: boolean; hasKm: boolean; hasFuel: boolean; hasDashboardPhoto: boolean };

/** « Documents » est fait quand le serveur autorise le départ ET que la vérification a été confirmée (ou n'est pas exigée). */
export function documentsDone(check: DepartureCheck | null | undefined): boolean {
  if (!check) return false;
  if (!check.canDepart) return false;
  const state = confirmationState(check);
  if (state === 'confirmed' || state === 'not_required') return true;
  // Politique non bloquante et anomalies documentaires : la confirmation est impossible, le départ reste permis (comme avant).
  return !check.enforced && check.blockingCount > 0;
}

/** « État » : inspection validée (ou signée), ou passée AVEC raison, kilométrage et carburant (ou photo du tableau de bord). */
export function etatDone(inspection: InspectionState): boolean {
  if (inspection.kind === 'validated' || inspection.kind === 'signed') return true;
  // Kilométrage ET carburant saisis à la main suffisent ; la photo du tableau de bord n'est qu'une autre façon de les relever (facultative).
  if (inspection.kind === 'skipped') return inspection.hasReason && inspection.hasKm && (inspection.hasFuel || inspection.hasDashboardPhoto);
  return false;
}

export type DepartInput = {
  check: DepartureCheck | null | undefined;
  inspection: InspectionState;
  /** Le contrat est signé par le client. */
  contractSigned: boolean;
  /** Si l'inspection a été faite (et non passée), le client doit avoir signé la carte des dommages. */
  inspectionSigned: boolean;
};

export type DepartSteps = { steps: { key: DepartStepKey; status: StepStatus }[]; currentKey: DepartStepKey | null };

/** La première étape non faite est « en cours », les suivantes sont verrouillées ; « Signature » est faite quand tout est signé. */
export function departSteps(input: DepartInput): DepartSteps {
  const signatureDone = input.contractSigned && (input.inspection.kind === 'skipped' || input.inspectionSigned);
  const drafts: { key: DepartStepKey; done: boolean }[] = [
    { key: 'documents', done: documentsDone(input.check) },
    { key: 'etat', done: etatDone(input.inspection) },
    { key: 'signature', done: signatureDone },
  ];
  let currentKey: DepartStepKey | null = null;
  const steps = drafts.map((draft) => {
    if (draft.done) return { key: draft.key, status: 'done' as const };
    if (currentKey !== null) return { key: draft.key, status: 'locked' as const };
    currentKey = draft.key;
    return { key: draft.key, status: 'current' as const };
  });
  return { steps, currentKey };
}

export type KeysBlock = 'documents' | 'etat' | 'signature' | 'payment' | 'caution';

/** Pourquoi « Remettre les clés » est grisé (null = possible). La raison est toujours affichée à l'écran. */
export function keysBlockReason(input: DepartInput & { collectNow: number; collectedNow: boolean }): KeysBlock | null {
  if (!documentsDone(input.check)) return 'documents';
  if (!etatDone(input.inspection)) return 'etat';
  const signatureDone = input.contractSigned && (input.inspection.kind === 'skipped' || input.inspectionSigned);
  if (!signatureDone) return 'signature';
  // Si une somme est due maintenant et que la personne a choisi de l'encaisser, elle doit être enregistrée avant les clés.
  if (input.collectNow > 0 && !input.collectedNow) return 'payment';
  return null;
}

/** Ce que chaque rôle voit au moment du départ. Un employé n'a JAMAIS accès au total, à la remise, aux frais ni aux barèmes. */
export type MoneyVisibility = {
  /** Total, À encaisser, Caution dans le dossier (propriétaire et responsable seulement). */
  figures: boolean;
  /** La carte « À encaisser maintenant » avec son montant et le choix Tout / Acompte / Plus tard. */
  collectNow: boolean;
  /** Le montant de la caution. */
  depositAmount: boolean;
  /** L'interrupteur « Caution reçue » (un fait, sans montant) : toujours visible. */
  depositSwitch: boolean;
  /** Paiements et caution détaillés dans la liste du dossier. */
  paymentsAndDeposit: boolean;
};

export function moneyVisibility(role: Role | null | undefined, employeesCanCollect: boolean): MoneyVisibility {
  if (isManagerRole(role)) return { figures: true, collectNow: true, depositAmount: true, depositSwitch: true, paymentsAndDeposit: true };
  return { figures: false, collectNow: employeesCanCollect, depositAmount: employeesCanCollect, depositSwitch: true, paymentsAndDeposit: false };
}

export type PayChoice = 'tout' | 'acompte' | 'plus_tard';

/** « À encaisser maintenant » selon le choix : tout le solde, l'acompte prévu non encore encaissé, ou rien. */
export function amountToCollect(choice: PayChoice, rental: { prixTotal: number | null; acomptePrevu: number; acomptePaye: number }): number {
  const total = rental.prixTotal ?? 0;
  const balance = Math.max(0, total - rental.acomptePaye);
  if (choice === 'tout') return balance;
  if (choice === 'acompte') return Math.min(balance, Math.max(0, rental.acomptePrevu - rental.acomptePaye));
  return 0;
}

/** Le montant UNIQUE qu'un employé voit en « À encaisser maintenant » : celui que l'agence fait payer au départ (acompte prévu, ou totalité du solde). */
export function employeeCollectAmount(rule: 'acompte' | 'total', rental: { prixTotal: number | null; acomptePrevu: number; acomptePaye: number }): number {
  return amountToCollect(rule === 'total' ? 'tout' : 'acompte', rental);
}

/** Choix proposé d'office au propriétaire, d'après la règle de l'agence. */
export const defaultPayChoice = (rule: 'acompte' | 'total'): PayChoice => (rule === 'total' ? 'tout' : 'acompte');

/** L'inspection est-elle « obligatoire » pour ce départ ? Sinon, le lien « Passer l'inspection » est proposé. */
export const canSkipInspection = (mode: InspectionMode, allowSkipForEmployees: boolean, role: Role | null | undefined): boolean =>
  mode === 'facultative' && (allowSkipForEmployees || isManagerRole(role));

export const SKIP_REASONS = ['client_presse', 'deja_inspectee', 'autre'] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];
/** Une raison « Autre » doit être écrite (3 caractères minimum, comme côté serveur). */
export const skipReasonValid = (code: SkipReason | null, text: string): boolean => code !== null && (code !== 'autre' || text.trim().length >= 3);

/** Première inspection de cette voiture : aucune inspection (ancienne ou nouvelle) et aucun dommage connu. */
export const isFirstInspection = (inspectionCount: number, knownDamageCount: number): boolean => inspectionCount === 0 && knownDamageCount === 0;
