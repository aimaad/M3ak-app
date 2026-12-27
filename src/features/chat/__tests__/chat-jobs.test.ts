import { createChatJobStore, DONE_KEEP_MS, parseStoredJobs } from '../chat-jobs';
import type { ChatAnswer } from '../types';

const answer = (conversationId = 'c1'): ChatAnswer => ({ conversationId, answer: 'Voilà', sources: [], cards: [] });

describe('questions du chat en arrière-plan', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('la question continue sans écran : le texte reçu puis la réponse restent dans le magasin', async () => {
    const store = createChatJobStore();
    let finish: (a: ChatAnswer) => void = () => undefined;
    let push: (text: string) => void = () => undefined;
    const promise = store.start({ key: 'c1', message: 'Qui a la Logan ?' }, (onText) => {
      push = onText;
      return new Promise<ChatAnswer>((resolve) => { finish = resolve; });
    });
    expect(store.get('c1')?.status).toBe('running');
    expect(store.running()).toHaveLength(1);
    push('Bonjour');
    expect(store.get('c1')?.streaming).toBe('Bonjour');
    finish(answer());
    await promise;
    expect(store.get('c1')).toMatchObject({ status: 'done', streaming: '', answer: { answer: 'Voilà' } });
    expect(store.running()).toHaveLength(0);
  });

  it('une deuxième question dans la même conversation attend la fin de la première', () => {
    const store = createChatJobStore();
    store.start({ key: 'c1', message: 'A' }, () => new Promise<ChatAnswer>(() => undefined));
    expect(store.start({ key: 'c1', message: 'B' }, () => Promise.resolve(answer()))).toBeNull();
    expect(store.get('c1')?.message).toBe('A');
    // une autre conversation n'est pas bloquée
    expect(store.start({ key: 'c2', message: 'C' }, () => Promise.resolve(answer('c2')))).not.toBeNull();
  });

  it('un échec reste visible (pour réessayer) et se relance', async () => {
    const store = createChatJobStore();
    const failing = store.start({ key: 'c1', message: 'A' }, () => Promise.reject(new Error('réseau')));
    await expect(failing).rejects.toThrow('réseau');
    expect(store.get('c1')).toMatchObject({ status: 'failed', message: 'A' });
    await store.start({ key: 'c1', message: 'A' }, () => Promise.resolve(answer()));
    expect(store.get('c1')?.status).toBe('done');
  });

  it('une réponse terminée disparaît du magasin après un moment', async () => {
    const store = createChatJobStore();
    await store.start({ key: 'c1', message: 'A' }, () => Promise.resolve(answer()));
    expect(store.get('c1')?.status).toBe('done');
    jest.advanceTimersByTime(DONE_KEEP_MS + 1);
    expect(store.get('c1')).toBeNull();
  });

  it('les écrans sont prévenus à chaque changement', async () => {
    const store = createChatJobStore();
    const listener = jest.fn();
    const off = store.subscribe(listener);
    await store.start({ key: 'c1', message: 'A' }, () => Promise.resolve(answer()));
    expect(listener).toHaveBeenCalled();
    const calls = listener.mock.calls.length;
    off();
    store.dismiss('c1');
    expect(listener.mock.calls.length).toBe(calls);
  });
});


describe('questions gardées après la fermeture de l\'app', () => {
  it('lit seulement les entrées valides', () => {
    expect(parseStoredJobs(null)).toEqual([]);
    expect(parseStoredJobs('pas du json')).toEqual([]);
    expect(parseStoredJobs('{"a":1}')).toEqual([]);
    expect(parseStoredJobs(JSON.stringify([{ key: 'c1', message: 'Salut', title: 'T', isNew: true }, { key: '', message: 'x' }, { message: 'y' }, null]))).toEqual([
      { key: 'c1', message: 'Salut', title: 'T', isNew: true },
    ]);
  });

  it('une question en cours est gardée, une réponse reçue non ; au retour elle est « à relancer »', async () => {
    jest.useFakeTimers();
    const store = createChatJobStore();
    store.start({ key: 'run', message: 'En cours', isNew: true, title: 'T' }, () => new Promise<ChatAnswer>(() => undefined));
    await store.start({ key: 'ok', message: 'Fini' }, () => Promise.resolve(answer('ok')));
    expect(store.unfinished().map((j) => j.key)).toEqual(['run']);

    const fresh = createChatJobStore();
    fresh.restore(store.unfinished(), new Error('interrompu'));
    expect(fresh.get('run')).toMatchObject({ status: 'failed', message: 'En cours', isNew: true, title: 'T' });
    expect(fresh.running()).toHaveLength(0);
    jest.useRealTimers();
  });
});
