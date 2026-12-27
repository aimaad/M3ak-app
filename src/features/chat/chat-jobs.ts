/**
 * Questions du chat qui continuent en arrière-plan : la demande ne dépend plus de l'écran. Quand on quitte la conversation pour une autre
 * page, la question reste en cours ; en revenant (ou depuis l'historique) on retrouve la réponse, en cours d'écriture ou terminée.
 * Magasin simple hors React (une entrée par conversation), lu par les écrans avec `useSyncExternalStore`.
 */
import type { ChatAnswer } from './types';

export type ChatJob = {
  /** Identifiant de la conversation (existante, ou neuve : l'app le crée et le serveur le reprend). */
  key: string;
  message: string;
  title: string | null;
  /** Conversation créée par cette question (l'app a fourni l'identifiant) : un nouvel essai doit la recréer. */
  isNew: boolean;
  status: 'running' | 'done' | 'failed';
  /** Début de la réponse déjà reçue (flux). */
  streaming: string;
  answer: ChatAnswer | null;
  error: unknown;
  startedAt: number;
};

/** Une réponse terminée reste un moment en mémoire (le temps que l'historique du serveur la contienne), puis disparaît. */
export const DONE_KEEP_MS = 2 * 60 * 1000;

export type ChatJobStore = ReturnType<typeof createChatJobStore>;

export function createChatJobStore(now: () => number = Date.now) {
  let jobs: ReadonlyMap<string, ChatJob> = new Map();
  const listeners = new Set<() => void>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  const publish = (next: Map<string, ChatJob>) => {
    jobs = next;
    listeners.forEach((listener) => listener());
  };
  const patch = (key: string, change: Partial<ChatJob>) => {
    const current = jobs.get(key);
    if (!current) return;
    publish(new Map(jobs).set(key, { ...current, ...change }));
  };
  const forget = (key: string) => {
    clearTimeout(timers.get(key));
    timers.delete(key);
    if (!jobs.has(key)) return;
    const next = new Map(jobs);
    next.delete(key);
    publish(next);
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    snapshot: () => jobs,
    get: (key: string | null | undefined) => (key ? jobs.get(key) ?? null : null),
    /**
     * Lance une question. Sans effet (renvoie null) si une question est déjà en cours dans cette conversation. `run` reçoit une fonction
     * qui enregistre le texte reçu au fil de l'eau. Renvoie la promesse de la réponse (rejetée en cas d'échec).
     */
    start(input: { key: string; message: string; title?: string | null; isNew?: boolean }, run: (onText: (text: string) => void) => Promise<ChatAnswer>): Promise<ChatAnswer> | null {
      if (jobs.get(input.key)?.status === 'running') return null;
      clearTimeout(timers.get(input.key));
      publish(new Map(jobs).set(input.key, { key: input.key, message: input.message, title: input.title ?? null, isNew: input.isNew ?? false, status: 'running', streaming: '', answer: null, error: null, startedAt: now() }));
      return run((text) => patch(input.key, { streaming: text })).then(
        (answer) => {
          patch(input.key, { status: 'done', answer, streaming: '' });
          timers.set(input.key, setTimeout(() => forget(input.key), DONE_KEEP_MS));
          return answer;
        },
        (error: unknown) => {
          patch(input.key, { status: 'failed', error, streaming: '' });
          throw error;
        }
      );
    },
    dismiss: forget,
    /** Remet en mémoire des questions retrouvées après la fermeture de l'app : elles sont « échouées » (à relancer), jamais « en cours ». */
    restore(entries: StoredJob[], error: unknown) {
      const next = new Map(jobs);
      for (const entry of entries) {
        if (next.has(entry.key)) continue;
        next.set(entry.key, { ...entry, status: 'failed', streaming: '', answer: null, error, startedAt: now() });
      }
      publish(next);
    },
    /** Questions à garder d'une ouverture de l'app à l'autre : celles en cours ou échouées (une réponse reçue est déjà dans l'historique). */
    unfinished: () => [...jobs.values()].filter((job) => job.status !== 'done').map(toStored),
    running: () => [...jobs.values()].filter((job) => job.status === 'running'),
  };
}

export type StoredJob = { key: string; message: string; title: string | null; isNew: boolean };
const toStored = (job: ChatJob): StoredJob => ({ key: job.key, message: job.message, title: job.title, isNew: job.isNew });

/** Lit ce qui a été enregistré, en ignorant tout ce qui n'a pas la bonne forme. */
export function parseStoredJobs(raw: string | null): StoredJob[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.flatMap((item): StoredJob[] => {
      const o = item as Partial<StoredJob> | null;
      if (!o || typeof o.key !== 'string' || typeof o.message !== 'string' || !o.key || !o.message) return [];
      return [{ key: o.key, message: o.message, title: typeof o.title === 'string' ? o.title : null, isNew: o.isNew === true }];
    });
  } catch {
    return [];
  }
}

/** Le magasin de l'application (un seul, partagé par tous les écrans). */
export const chatJobs = createChatJobStore();
