// Chemins de fichiers lus par le SERVEUR avec le rôle service : ils doivent rester dans le dossier de l'agence (ou de l'entité). Module pur, testé.

/** Vrai si `path` est un fichier sous `<dossier1>/<dossier2>/…` : jamais un autre dossier, jamais « .. », jamais le dossier lui-même. */
export function pathUnder(path: unknown, ...folders: string[]): path is string {
  if (typeof path !== 'string' || folders.length === 0 || folders.some((f) => !f || f.includes('/') || f.includes('..'))) return false;
  const prefix = `${folders.join('/')}/`;
  return path.startsWith(prefix) && path.length > prefix.length && !path.includes('..') && !path.includes('//');
}
