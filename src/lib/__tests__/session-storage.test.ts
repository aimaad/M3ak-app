import { CHUNK_SIZE, chunkedStore, safeKey, type KeyValueStore } from '../session-storage';

const memory = (): KeyValueStore & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: async (k) => data.get(k) ?? null, setItem: async (k, v) => void data.set(k, v), removeItem: async (k) => void data.delete(k) };
};

describe('session dans le coffre sécurisé (découpée en morceaux)', () => {
  const session = JSON.stringify({ access_token: 'a'.repeat(1400), refresh_token: 'r'.repeat(400), user: { id: 'u', email: 'x@y.z', meta: 'm'.repeat(2500) } });

  it('découpe une grande session et la relit à l\'identique', async () => {
    const secure = memory();
    const store = chunkedStore(secure, null);
    await store.setItem('sb-abc-auth-token', session);
    expect(session.length).toBeGreaterThan(CHUNK_SIZE * 2);
    for (const value of secure.data.values()) expect(value.length).toBeLessThanOrEqual(CHUNK_SIZE);
    expect(await store.getItem('sb-abc-auth-token')).toBe(session);
  });

  it('une nouvelle session plus courte ne laisse aucun ancien morceau', async () => {
    const secure = memory();
    const store = chunkedStore(secure, null);
    await store.setItem('k', session);
    await store.setItem('k', 'court');
    expect(await store.getItem('k')).toBe('court');
    expect([...secure.data.keys()].sort()).toEqual(['k.0', 'k.n']);
  });

  it('un morceau manquant rend la session illisible (absente), jamais à moitié lue', async () => {
    const secure = memory();
    const store = chunkedStore(secure, null);
    await store.setItem('k', session);
    secure.data.delete('k.1');
    expect(await store.getItem('k')).toBeNull();
  });

  it('migre une ancienne session non chiffrée dans le coffre puis l\'efface de l\'ancien stockage', async () => {
    const secure = memory();
    const legacy = memory();
    legacy.data.set('k', session);
    const store = chunkedStore(secure, legacy);
    expect(await store.getItem('k')).toBe(session);
    expect(legacy.data.has('k')).toBe(false);
    expect(await store.getItem('k')).toBe(session); // maintenant lue depuis le coffre
  });

  it('écrire ou supprimer ne laisse aucune copie en clair', async () => {
    const secure = memory();
    const legacy = memory();
    legacy.data.set('k', 'ancienne');
    const store = chunkedStore(secure, legacy);
    await store.setItem('k', session);
    expect(legacy.data.has('k')).toBe(false);
    legacy.data.set('k', 'revenue');
    await store.removeItem('k');
    expect(legacy.data.has('k')).toBe(false);
    expect(secure.data.size).toBe(0);
    expect(await store.getItem('k')).toBeNull();
  });

  it('les clés sont adaptées aux règles du coffre', () => {
    expect(safeKey('sb-abc.def:auth/token')).toBe('sb-abc.def_auth_token');
  });
});
