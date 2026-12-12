import * as LegacyFileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { ShareError } from '@/features/departure/share';

/** Télécharge le fichier dans le téléphone puis ouvre la feuille de partage (WhatsApp, Drive, Fichiers…) : pas de navigateur. */
export async function shareRemoteFile(url: string, filename: string, mimeType: string, uti: string): Promise<void> {
  if (Platform.OS === 'web') { throw new ShareError('link_failed'); }
  const target = `${LegacyFileSystem.cacheDirectory}${filename}`;
  const download = await LegacyFileSystem.downloadAsync(url, target).catch(() => { throw new ShareError('network'); });
  if (download.status < 200 || download.status >= 300) throw new ShareError('link_failed');
  if (!(await Sharing.isAvailableAsync())) throw new ShareError('link_failed');
  await Sharing.shareAsync(download.uri, { mimeType, UTI: uti });
}

/** Fichier déjà sur le téléphone (ex. le PDF qu'on vient de fabriquer) : feuille de partage directe, sans téléchargement. */
export async function shareLocalFile(uri: string, mimeType: string, uti: string): Promise<void> {
  if (Platform.OS === 'web' || !(await Sharing.isAvailableAsync())) throw new ShareError('link_failed');
  await Sharing.shareAsync(uri, { mimeType, UTI: uti });
}
