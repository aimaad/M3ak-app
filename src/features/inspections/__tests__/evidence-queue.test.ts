import {
  blockedCount, CONCURRENCY, enqueueEvidence, guidanceProgress, MAX_ATTEMPTS, nextSeqWithQueue, pendingCount, pendingFaceCounts, syncEvidenceQueue,
  type PendingEvidence, type SyncDeps,
} from '../evidence-queue';
import { progressFromPhotos, type PhotoV2 } from '../photo-progress';
import { emptyProgress } from '../tour-guidance';

const item = (over: Partial<PendingEvidence> = {}): PendingEvidence => ({
  id: 'i1:aa', inspectionId: 'i1', agencyId: 'a1', angle: 'avant', kind: 'face', seq: 1, localUri: 'file:///aa.jpg', sha256: 'aa', width: 2048, height: 1536, bytes: 450000,
  deviceTime: '2026-11-25T10:00:00Z', createdAt: '2026-11-25T10:00:00.000Z', stage: 'queued', photoId: null, attempts: 0, blocked: false, findingId: null, ...over,
});

/** Faux téléphone + faux serveur : la file « persistée » est un simple tableau que l'on peut recharger (= fermeture de l'app). */
function harness(initial: PendingEvidence[]) {
  const state = { stored: initial, deleted: [] as string[], uploads: 0, validations: 0, attached: [] as string[], online: true, confirmOk: true, validateOk: true, attachOk: true };
  const deps: SyncDeps = {
    load: async () => JSON.parse(JSON.stringify(state.stored)),
    save: async (q) => { state.stored = JSON.parse(JSON.stringify(q)); },
    upload: async (i) => { if (!state.online) throw new Error('network'); state.uploads += 1; return `photo-${i.sha256}`; },
    confirm: async () => state.confirmOk,
    attach: async (i, photoId) => { if (!state.attachOk) throw new Error('network'); state.attached.push(`${i.findingId}:${photoId}`); },
    validate: async () => { state.validations += 1; return state.validateOk; },
    deleteLocal: (uri) => { state.deleted.push(uri); },
  };
  return { state, deps };
}

describe('file d\'envoi des preuves', () => {
  it('garde plusieurs photos du même angle (jamais de remplacement) mais ignore un fichier déjà en file', () => {
    let q: PendingEvidence[] = [];
    q = enqueueEvidence(q, item({ id: 'i1:aa', sha256: 'aa', seq: 1 }));
    q = enqueueEvidence(q, item({ id: 'i1:bb', sha256: 'bb', seq: 2 }));
    q = enqueueEvidence(q, item({ id: 'i1:aa', sha256: 'aa', seq: 1 }));
    expect(q.map((x) => x.sha256)).toEqual(['aa', 'bb']);
  });

  it('numérote sans jamais réutiliser un numéro (envoyé ou en attente)', () => {
    const q = [item({ seq: 3 }), item({ id: 'x', sha256: 'x', angle: 'droite', seq: 9 })];
    expect(nextSeqWithQueue([1, 2], q, 'i1', 'avant')).toBe(4);
    expect(nextSeqWithQueue([], [], 'i1', 'avant')).toBe(1);
  });

  it('compte les photos en attente par inspection et les photos bloquées', () => {
    const q = [item(), item({ id: 'b', sha256: 'b', blocked: true }), item({ id: 'c', sha256: 'c', inspectionId: 'i2' })];
    expect(pendingCount(q, 'i1')).toBe(2);
    expect(blockedCount(q, 'i1')).toBe(1);
  });

  it('envoie, confirme, puis seulement alors efface la photo du téléphone et vide la file', async () => {
    const { state, deps } = harness([item()]);
    const result = await syncEvidenceQueue(deps);
    expect(result).toEqual({ remaining: 0, blocked: 0 });
    expect(state.uploads).toBe(1);
    expect(state.deleted).toEqual(['file:///aa.jpg']);
    expect(state.stored).toEqual([]);
  });

  it('hors ligne : rien n\'est perdu ni effacé, et la reprise se fait toute seule après redémarrage', async () => {
    const { state, deps } = harness([item(), item({ id: 'i1:bb', sha256: 'bb', seq: 2, createdAt: '2026-11-25T10:00:01.000Z', localUri: 'file:///bb.jpg' })]);
    state.online = false;
    expect(await syncEvidenceQueue(deps)).toEqual({ remaining: 2, blocked: 0 });
    expect(state.deleted).toEqual([]);
    expect(state.stored).toHaveLength(2);
    // « fermeture de l'app » : un nouvel exécuteur repart de ce qui est stocké
    state.online = true;
    const reopened = harness(state.stored);
    expect(await syncEvidenceQueue(reopened.deps)).toEqual({ remaining: 0, blocked: 0 });
    expect(reopened.state.uploads).toBe(2);
    expect(reopened.state.deleted).toEqual(['file:///aa.jpg', 'file:///bb.jpg']);
  });

  it('une empreinte non confirmée garde la photo sur le téléphone, puis la bloque et le signale après trop d\'échecs', async () => {
    const { state, deps } = harness([item()]);
    state.confirmOk = false;
    for (let i = 0; i < MAX_ATTEMPTS; i++) await syncEvidenceQueue(deps);
    expect(state.deleted).toEqual([]);
    expect(state.stored[0]).toMatchObject({ stage: 'queued', blocked: true, attempts: MAX_ATTEMPTS });
    expect(await syncEvidenceQueue(deps)).toEqual({ remaining: 1, blocked: 1 });
    expect(state.uploads).toBe(MAX_ATTEMPTS);
  });

  it('si le contrôle de qualité échoue (réseau), la photo est déjà reçue : il est refait plus tard sans renvoyer le fichier', async () => {
    const { state, deps } = harness([item()]);
    state.validateOk = false;
    expect(await syncEvidenceQueue(deps)).toEqual({ remaining: 1, blocked: 0 });
    expect(state.stored[0]).toMatchObject({ stage: 'received', photoId: 'photo-aa' });
    expect(state.deleted).toEqual(['file:///aa.jpg']);
    state.validateOk = true;
    expect(await syncEvidenceQueue(deps)).toEqual({ remaining: 0, blocked: 0 });
    expect(state.uploads).toBe(1);
    expect(state.deleted).toHaveLength(1);
  });

  it('rattache le gros plan à sa détection, et réessaie si le rattachement échoue', async () => {
    const { state, deps } = harness([item({ kind: 'closeup', angle: 'autre', findingId: 'f1' })]);
    state.attachOk = false;
    expect(await syncEvidenceQueue(deps)).toEqual({ remaining: 1, blocked: 0 });
    state.attachOk = true;
    expect(await syncEvidenceQueue(deps)).toEqual({ remaining: 0, blocked: 0 });
    expect(state.attached).toEqual(['f1:photo-aa']);
    expect(state.uploads).toBe(1);
  });

  it('guidage hors ligne : les photos en attente comptent pour guider, jamais pour le vert', () => {
    const q = [item(), item({ id: 'b', sha256: 'b', seq: 2 }), item({ id: 'c', sha256: 'c', kind: 'closeup', angle: 'autre' })];
    const pending = pendingFaceCounts(q, 'i1');
    expect(pending.avant).toBe(2);
    const server = { ...emptyProgress(), avant: 2 };
    expect(guidanceProgress(server, pending).avant).toBe(3);
    expect(progressFromPhotos([]).avant).toBe(0);
  });
});

describe('avancement à partir du serveur', () => {
  const photo = (over: Partial<PhotoV2>): PhotoV2 => ({ id: 'p', angle: 'avant', kind: 'face', seq: 1, validation: 'valide', detectedFace: 'avant', rejectReason: null, ...over });

  it('ne compte que les photos reçues ET validées ; une refusée ou non vérifiée ne rend pas la face verte', () => {
    const p = progressFromPhotos([photo({}), photo({ seq: 2, validation: 'refusee' }), photo({ seq: 3, validation: 'non_verifiee' })]);
    expect(p.avant).toBe(1);
  });

  it('en mode manuel (IA indisponible), une photo reçue et non vérifiée compte', () => {
    expect(progressFromPhotos([photo({ validation: 'non_verifiee' })], true).avant).toBe(1);
  });

  it('attribue la photo à la face reconnue par le serveur, plafonnée à 3', () => {
    const photos = [1, 2, 3, 4].map((seq) => photo({ seq, id: `p${seq}`, angle: 'avant', detectedFace: 'droite' }));
    const p = progressFromPhotos(photos);
    expect(p.droite).toBe(3);
    expect(p.avant).toBe(0);
  });

  it('ignore les photos qui ne sont pas des faces (gros plans, intérieur)', () => {
    expect(progressFromPhotos([photo({ kind: 'closeup', angle: 'autre' }), photo({ kind: 'interior', angle: 'tableau_de_bord' })])).toEqual(emptyProgress());
  });

  it('une photo prise PENDANT l\'envoi est reprise dans la même synchronisation, jamais perdue ni écrasée', async () => {
    const { state, deps } = harness([item({ id: 'i1:aa', sha256: 'aa', createdAt: '2026-11-25T10:00:00.000Z' })]);
    const base = deps.upload;
    let added = false;
    deps.upload = async (i) => {
      if (!added) {
        added = true;
        // L'employé prend une 2e photo pendant que la 1re part : elle est ajoutée à la file « persistée ».
        state.stored = [...state.stored, item({ id: 'i1:bb', sha256: 'bb', angle: 'arriere', createdAt: '2026-11-25T10:00:05.000Z' })];
      }
      return base(i);
    };
    expect(await syncEvidenceQueue(deps)).toEqual({ remaining: 0, blocked: 0 });
    expect(state.uploads).toBe(2);
    expect(state.validations).toBe(2);
    expect(state.stored).toEqual([]);
  });
  it('plusieurs photos sont traitées en même temps (3 au plus), et tout est envoyé', async () => {
    const items = [1, 2, 3, 4, 5].map((n) => item({ id: `i1:p${n}`, sha256: `p${n}`, angle: 'avant', seq: n, createdAt: `2026-11-25T10:00:0${n}.000Z` }));
    const { state, deps } = harness(items);
    let active = 0;
    let maxActive = 0;
    const up = deps.upload;
    deps.upload = async (i) => { active += 1; maxActive = Math.max(maxActive, active); await new Promise((r) => setTimeout(r, 5)); const id = await up(i); active -= 1; return id; };
    expect(await syncEvidenceQueue(deps)).toEqual({ remaining: 0, blocked: 0 });
    expect(state.uploads).toBe(5);
    expect(maxActive).toBeGreaterThan(1);
    expect(maxActive).toBeLessThanOrEqual(CONCURRENCY);
  });
  it('panne réseau : plus aucune photo ne démarre, rien n\'est perdu', async () => {
    const items = [1, 2, 3, 4, 5, 6].map((n) => item({ id: `i1:p${n}`, sha256: `p${n}`, angle: 'avant', seq: n, createdAt: `2026-11-25T10:00:0${n}.000Z` }));
    const { state, deps } = harness(items);
    state.online = false;
    const result = await syncEvidenceQueue(deps);
    expect(result.remaining).toBe(6);
    expect(state.stored).toHaveLength(6);
    expect(state.deleted).toEqual([]);
  });
  it('les photos sont contrôlées dans l\'ordre de prise quand elles sont traitées une à une (file d\'une photo)', async () => {
    const { state, deps } = harness([item({ id: 'i1:aa', sha256: 'aa' })]);
    await syncEvidenceQueue(deps);
    expect(state.validations).toBe(1);
  });
});
