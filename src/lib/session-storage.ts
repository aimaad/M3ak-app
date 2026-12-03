// Stockage de la SESSION de connexion (jetons Supabase) dans le coffre sécurisé du téléphone (Keychain iOS, Keystore Android), et non plus dans un
// fichier lisible. Le coffre limite la taille d'une valeur (≈ 2 Ko) alors qu'une session fait plus : on la découpe en morceaux.
// Migration en douceur : une session déjà enregistrée dans l'ancien stockage est déplacée dans le coffre à la première lecture, puis effacée de l'ancien.

export type KeyValueStore = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

/** Taille d'un morceau (caractères) : sous la limite du coffre, avec de la marge. */
export const CHUNK_SIZE = 1500;

/** Le coffre n'accepte que lettres, chiffres, « . », « - » et « _ » dans les clés. */
export const safeKey = (key: string): string => key.replace(/[^A-Za-z0-9._-]/g, '_');

/**
 * Stockage découpé en morceaux : `<clé>.n` contient le nombre de morceaux, `<clé>.0`, `<clé>.1`… leur contenu. Le compteur est écrit EN DERNIER :
 * une écriture interrompue ne laisse jamais une session à moitié lisible (elle est simplement absente, l'utilisateur se reconnecte).
 */
export function chunkedStore(secure: KeyValueStore, legacy: KeyValueStore | null, chunkSize = CHUNK_SIZE): KeyValueStore {
  const countKey = (key: string) => `${safeKey(key)}.n`;
  const partKey = (key: string, index: number) => `${safeKey(key)}.${index}`;

  async function readCount(key: string): Promise<number> {
    const raw = await secure.getItem(countKey(key));
    const count = raw === null ? 0 : Number(raw);
    return Number.isInteger(count) && count > 0 && count < 100 ? count : 0;
  }

  async function removeParts(key: string): Promise<void> {
    const count = await readCount(key);
    await secure.removeItem(countKey(key));
    for (let index = 0; index < count; index++) await secure.removeItem(partKey(key, index));
  }

  async function write(key: string, value: string): Promise<void> {
    await removeParts(key);
    const parts: string[] = [];
    for (let at = 0; at < value.length; at += chunkSize) parts.push(value.slice(at, at + chunkSize));
    for (let index = 0; index < parts.length; index++) await secure.setItem(partKey(key, index), parts[index]);
    await secure.setItem(countKey(key), String(parts.length));
  }

  return {
    async getItem(key) {
      const count = await readCount(key);
      if (count > 0) {
        let value = '';
        for (let index = 0; index < count; index++) {
          const part = await secure.getItem(partKey(key, index));
          if (part === null) return null; // morceau manquant : session illisible, on la considère absente
          value += part;
        }
        return value;
      }
      // Ancienne session (stockage non chiffré) : on la déplace dans le coffre, puis on l'efface de l'ancien stockage.
      if (legacy) {
        const old = await legacy.getItem(key);
        if (old !== null) {
          await write(key, old);
          await legacy.removeItem(key);
          return old;
        }
      }
      return null;
    },
    async setItem(key, value) {
      await write(key, value);
      if (legacy) await legacy.removeItem(key); // plus jamais de copie en clair
    },
    async removeItem(key) {
      await removeParts(key);
      if (legacy) await legacy.removeItem(key);
    },
  };
}
