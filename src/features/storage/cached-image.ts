import * as LegacyFileSystem from 'expo-file-system/legacy';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { useSignedUrl } from './hooks';

/**
 * Cache disque des images NON sensibles (logo, photos de profil, photos de véhicules) : téléchargées une seule fois, puis lues sur
 * le téléphone (affichage immédiat, même hors connexion). Les chemins de ces fichiers changent à chaque nouvel envoi
 * (nom avec l'heure), donc une image remplacée n'est jamais périmée. Le dossier est celui du cache de l'OS : il peut le vider à tout moment.
 * Ne JAMAIS l'utiliser pour les documents clients (CIN, permis) : ils ne sont pas copiés sur le téléphone.
 */
const CACHE_FOLDER = 'images/';

/** Nom de fichier du cache pour un fichier du stockage (déterministe, sans caractère spécial). */
export function cacheFileName(bucket: string, path: string): string {
  const safe = `${bucket}__${path}`.replace(/[^a-zA-Z0-9._-]/g, '_');
  return /\.(png|jpe?g|webp)$/i.test(safe) ? safe : `${safe}.img`;
}

function targetOf(bucket: string, path: string): string | null {
  const base = LegacyFileSystem.cacheDirectory;
  return base ? `${base}${CACHE_FOLDER}${cacheFileName(bucket, path)}` : null;
}

async function cachedFile(bucket: string, path: string): Promise<string | null> {
  try {
    const target = targetOf(bucket, path);
    if (!target) return null;
    const info = await LegacyFileSystem.getInfoAsync(target);
    return info.exists && (info.size ?? 1) > 0 ? target : null;
  } catch {
    return null;
  }
}

async function download(url: string, bucket: string, path: string): Promise<string | null> {
  try {
    const target = targetOf(bucket, path);
    if (!target) return null;
    await LegacyFileSystem.makeDirectoryAsync(`${LegacyFileSystem.cacheDirectory}${CACHE_FOLDER}`, { intermediates: true }).catch(() => undefined);
    const result = await LegacyFileSystem.downloadAsync(url, target);
    if (result.status !== 200) {
      await LegacyFileSystem.deleteAsync(target, { idempotent: true }).catch(() => undefined);
      return null;
    }
    return result.uri;
  } catch {
    return null;
  }
}

/**
 * Adresse d'une image à afficher : le fichier du cache s'il existe (aucun appel réseau), sinon l'adresse signée du serveur pendant
 * qu'on la télécharge dans le cache pour la prochaine fois. `undefined` tant qu'il n'y a rien à montrer.
 */
export function useCachedImage(bucket: string, path: string | undefined): string | undefined {
  const key = path ? `${bucket}/${path}` : null;
  const [local, setLocal] = useState<{ key: string; uri: string | null } | null>(null);
  const checked = !!key && local?.key === key;
  const uri = checked ? local.uri : null;
  const native = Platform.OS !== 'web';

  // 1. Y a-t-il déjà une copie sur le téléphone ?
  useEffect(() => {
    if (!key || !path || !native) return;
    let cancelled = false;
    void cachedFile(bucket, path).then((file) => {
      if (!cancelled) setLocal({ key, uri: file });
    });
    return () => {
      cancelled = true;
    };
  }, [key, bucket, path, native]);

  // 2. Sinon : adresse signée du serveur (seulement une fois la vérification faite), puis copie dans le cache.
  const signed = useSignedUrl(bucket, key && (!native || (checked && !uri)) ? path : undefined).data;
  useEffect(() => {
    if (!key || !path || !native || !checked || uri || !signed) return;
    let cancelled = false;
    void download(signed, bucket, path).then((file) => {
      if (!cancelled && file) setLocal({ key, uri: file });
    });
    return () => {
      cancelled = true;
    };
  }, [key, bucket, path, native, checked, uri, signed]);

  return uri ?? signed;
}
