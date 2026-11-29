// File d'envoi PERSISTANTE des photos de preuve (inspection v2). Même principe que l'ancienne file (photo gardée sur le téléphone,
// envoi automatique au retour du réseau), avec en plus : plusieurs photos par face (jamais de remplacement), confirmation de la
// RÉCEPTION et de l'EMPREINTE par le serveur avant d'effacer la photo du téléphone.
// Logique pure + exécuteur à dépendances injectées : testable sans téléphone ni réseau.
import { FACE_OF_ANGLE, FACES, PHOTOS_PER_FACE, type Face } from '../../../supabase/functions/_shared/inspection-v2';
import type { EvidenceKind } from './evidence';
import { emptyProgress, type TourProgress } from './tour-guidance';

export const MAX_ATTEMPTS = 5;

export type PendingEvidence = {
  id: string;
  inspectionId: string;
  agencyId: string;
  angle: string;
  kind: EvidenceKind;
  seq: number;
  localUri: string;
  sha256: string;
  width: number;
  height: number;
  bytes: number;
  deviceTime: string;
  createdAt: string;
  /** `queued` : pas encore reçue par le serveur. `received` : reçue et empreinte confirmée (le fichier local a été effacé). */
  stage: 'queued' | 'received';
  photoId: string | null;
  attempts: number;
  /** Trop d'échecs ou empreinte différente : la photo reste sur le téléphone, jamais effacée, et l'app le signale. */
  blocked: boolean;
  /** Gros plan : détection à laquelle la photo doit être rattachée. */
  findingId: string | null;
  /** Mesures de la prise de vue (netteté, luminosité, prise forcée). */
  captureMeta?: Record<string, string | number | boolean> | null;
};

/** Ajoute une photo ; un même fichier (même empreinte, même inspection) n'est jamais ajouté deux fois. Aucun remplacement. */
export function enqueueEvidence(queue: PendingEvidence[], item: PendingEvidence): PendingEvidence[] {
  if (queue.some((q) => q.inspectionId === item.inspectionId && q.sha256 === item.sha256)) return queue;
  return [...queue, item];
}
export const removeEvidence = (queue: PendingEvidence[], id: string): PendingEvidence[] => queue.filter((q) => q.id !== id);
export const forInspection = (queue: PendingEvidence[], inspectionId: string): PendingEvidence[] => queue.filter((q) => q.inspectionId === inspectionId);
/** Nombre à afficher dans « N photos en attente d'envoi » : tout ce que le serveur n'a pas encore entièrement traité. */
export const pendingCount = (queue: PendingEvidence[], inspectionId: string): number => forInspection(queue, inspectionId).length;
export const blockedCount = (queue: PendingEvidence[], inspectionId: string): number => forInspection(queue, inspectionId).filter((q) => q.blocked).length;

/** Numéro de photo suivant pour un angle, en comptant celles déjà envoyées ET celles en attente (les numéros ne se réutilisent jamais). */
export function nextSeqWithQueue(serverSeqs: number[], queue: PendingEvidence[], inspectionId: string, angle: string): number {
  const queued = forInspection(queue, inspectionId).filter((q) => q.angle === angle).map((q) => q.seq);
  return Math.max(0, ...serverSeqs, ...queued) + 1;
}

/** Photos de face en attente, par face (pour continuer le guidage hors ligne sans jamais afficher « vert »). */
export function pendingFaceCounts(queue: PendingEvidence[], inspectionId: string): TourProgress {
  const counts = emptyProgress();
  for (const q of forInspection(queue, inspectionId)) {
    const face = q.kind === 'face' ? (FACE_OF_ANGLE[q.angle] as Face | undefined) : undefined;
    if (face) counts[face] += 1;
  }
  return counts;
}

/** Avancement pour le GUIDAGE : serveur + en attente (on peut continuer à marcher hors ligne). L'affichage « vert » n'utilise que le serveur. */
export function guidanceProgress(server: TourProgress, pending: TourProgress): TourProgress {
  return Object.fromEntries(FACES.map((f) => [f, Math.min(PHOTOS_PER_FACE, server[f] + pending[f])])) as TourProgress;
}

export type SyncDeps = {
  load: () => Promise<PendingEvidence[]>;
  save: (queue: PendingEvidence[]) => Promise<void>;
  /** Envoie le fichier et enregistre la ligne ; retourne l'identifiant de la photo (idempotent : un renvoi retrouve la même ligne). */
  upload: (item: PendingEvidence) => Promise<string>;
  /** Le serveur confirme-t-il la réception ET la même empreinte (ligne + fichier de la même taille) ? */
  confirm: (item: PendingEvidence, photoId: string) => Promise<boolean>;
  /** Rattache un gros plan à sa détection. */
  attach: (item: PendingEvidence, photoId: string) => Promise<void>;
  /** Contrôle de qualité par le serveur ; `false` = à refaire plus tard (réseau). Sans IA : `true` (décision définitive, mode manuel). */
  validate: (photoId: string) => Promise<boolean>;
  deleteLocal: (uri: string) => void;
  /** Modification atomique de la file (relit, change, écrit, sans jamais croiser une autre écriture). Par défaut : relire puis écrire. */
  mutate?: (change: (queue: PendingEvidence[]) => PendingEvidence[]) => Promise<PendingEvidence[]>;
};

let running = false;
/** Nombre maximal de passages dans une même synchronisation (des photos prises PENDANT l'envoi sont reprises au passage suivant). */
const MAX_ROUNDS = 25;
/** Nombre de photos traitées en parallèle (envoi, confirmation, contrôle par l'IA). */
export const CONCURRENCY = 3;

/**
 * Traite la file dans l'ordre de prise, par groupes de photos en parallèle (envoi, confirmation, contrôle par le serveur). S'arrête à la première panne réseau.
 * Une photo n'est effacée du téléphone qu'après confirmation du serveur.
 * Une photo prise pendant qu'une synchronisation tourne est reprise dès que la précédente est finie (nouveau passage), sans attendre un autre déclencheur.
 * Chaque modification relit la file la plus récente avant d'écrire : une photo ajoutée en parallèle n'est jamais écrasée.
 */
export async function syncEvidenceQueue(deps: SyncDeps): Promise<{ remaining: number; blocked: number }> {
  if (running) return { remaining: (await deps.load()).length, blocked: 0 };
  running = true;
  // Sans verrou fourni : modifications mises en file, l'une après l'autre (plusieurs photos sont traitées en parallèle).
  let chain: Promise<unknown> = Promise.resolve();
  const mutate = deps.mutate ?? ((change: (q: PendingEvidence[]) => PendingEvidence[]) => {
    const run = chain.then(async () => { const next = change(await deps.load()); await deps.save(next); return next; });
    chain = run.catch(() => undefined);
    return run;
  });
  try {
    const tried = new Set<string>();
    let queue = await deps.load();
    for (let round = 0; round < MAX_ROUNDS; round++) {
      queue = await deps.load();
      const todo = queue.filter((q) => !q.blocked && !tried.has(q.id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      if (todo.length === 0) break;
      let failed = false;
      let next = 0;
      // Plusieurs photos en même temps (envoi + contrôle de l'IA se chevauchent) : le temps total n'est plus la SOMME des temps de chaque photo.
      const worker = async () => {
        while (!failed) {
          const original = todo[next++];
          if (!original) return;
          tried.add(original.id);
          let item = queue.find((q) => q.id === original.id);
          if (!item || item.blocked) continue;
          const update = async (changed: PendingEvidence) => {
            queue = await mutate((q) => q.map((x) => (x.id === changed.id ? changed : x)));
            item = changed;
          };
          try {
            if (item.stage === 'queued') {
              const photoId = await deps.upload(item);
              if (!(await deps.confirm(item, photoId))) {
                const attempts = item.attempts + 1;
                await update({ ...item, attempts, blocked: attempts >= MAX_ATTEMPTS });
                continue;
              }
              // Reçue et empreinte confirmée : seulement maintenant, le fichier du téléphone peut partir.
              await update({ ...item, stage: 'received', photoId });
              deps.deleteLocal(item.localUri);
            }
            if (item.findingId && item.photoId) await deps.attach(item, item.photoId);
            if (item.photoId && (await deps.validate(item.photoId))) {
              const doneId = item.id;
              queue = await mutate((q) => removeEvidence(q, doneId));
            }
          } catch {
            // Réseau coupé ou erreur serveur : on garde tout et on réessaiera (une panne réseau n'use jamais les tentatives) ;
            // inutile d'insister : plus aucune photo ne démarre.
            failed = true;
            return;
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, todo.length) }, worker));
      if (failed) break;
    }
    return { remaining: queue.length, blocked: queue.filter((q) => q.blocked).length };
  } finally {
    running = false;
  }
}
