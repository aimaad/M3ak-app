// Branchement réel de la file d'envoi des preuves : stockage du téléphone, serveur, et mise en file d'une nouvelle photo.
import { deleteLocalPhoto, persistCapturedPhoto } from './local-photo-storage';
import { prepareEvidence, attachCloseup, confirmEvidence, uploadEvidence, validateEvidence, type CaptureMeta, type EvidenceKind, type PreparedEvidence } from './evidence';
import { enqueueEvidence, nextSeqWithQueue, syncEvidenceQueue, type PendingEvidence, type SyncDeps } from './evidence-queue';
import { loadEvidenceQueue, mutateEvidenceQueue, saveEvidenceQueue } from './evidence-queue-storage';

export const realSyncDeps: SyncDeps = {
  load: loadEvidenceQueue,
  save: saveEvidenceQueue,
  upload: (item) => uploadEvidence({ agencyId: item.agencyId, inspectionId: item.inspectionId, angle: item.angle, kind: item.kind, seq: item.seq, prepared: { uri: item.localUri, sha256: item.sha256, width: item.width, height: item.height, bytes: item.bytes, deviceTime: item.deviceTime, meta: item.captureMeta ?? null } }),
  confirm: (item, photoId) => confirmEvidence(item, photoId),
  attach: (item, photoId) => attachCloseup(item.findingId as string, photoId),
  validate: async (photoId) => !(await validateEvidence(photoId)).retry,
  deleteLocal: deleteLocalPhoto,
  mutate: mutateEvidenceQueue,
};

export const syncEvidenceNow = () => syncEvidenceQueue(realSyncDeps);

/** Garde la photo sur le téléphone (dossier qui survit aux redémarrages) et l'ajoute à la file. Rien n'est encore envoyé. */
export async function queueEvidence(input: { agencyId: string; inspectionId: string; angle: string; kind: EvidenceKind; seq: number; prepared: PreparedEvidence; findingId?: string | null; meta?: CaptureMeta | null }): Promise<PendingEvidence> {
  const { prepared } = input;
  const localUri = persistCapturedPhoto(prepared.uri, `${prepared.sha256}.jpg`);
  const item: PendingEvidence = {
    id: `${input.inspectionId}:${prepared.sha256}`, inspectionId: input.inspectionId, agencyId: input.agencyId, angle: input.angle, kind: input.kind, seq: input.seq,
    localUri, sha256: prepared.sha256, width: prepared.width, height: prepared.height, bytes: prepared.bytes, deviceTime: prepared.deviceTime,
    createdAt: new Date().toISOString(), stage: 'queued', photoId: null, attempts: 0, blocked: false, findingId: input.findingId ?? null, captureMeta: input.meta ?? null,
  };
  await mutateEvidenceQueue((queue) => enqueueEvidence(queue, item));
  return item;
}

/** Photo prise par la caméra → réduite, empreinte calculée, gardée sur le téléphone et mise en file. L'envoi se fait ensuite (`syncNow`). */
export async function captureAndQueue(input: { agencyId: string; inspectionId: string; angle: string; kind: EvidenceKind; pictureUri: string; serverSeqs: number[]; findingId?: string | null; meta?: CaptureMeta | null; override?: { resize: { width: number } | { height: number } | null; quality: number } }): Promise<PendingEvidence> {
  const prepared = await prepareEvidence(input.pictureUri, input.kind, input.override ? { ...input.override, meta: input.meta ?? null } : undefined);
  const seq = nextSeqWithQueue(input.serverSeqs, await loadEvidenceQueue(), input.inspectionId, input.angle);
  return queueEvidence({ agencyId: input.agencyId, inspectionId: input.inspectionId, angle: input.angle, kind: input.kind, seq, prepared, findingId: input.findingId, meta: input.meta });
}
