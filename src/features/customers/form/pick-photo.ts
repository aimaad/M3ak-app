import * as ImagePicker from 'expo-image-picker';

/** Photo d'un document : caméra ou galerie (même qualité que le champ photo existant). */
export async function pickDocumentPhoto(source: 'camera' | 'library'): Promise<string | null> {
  const permission = source === 'library' ? await ImagePicker.requestMediaLibraryPermissionsAsync() : await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) return null;
  const result = source === 'library' ? await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 }) : await ImagePicker.launchCameraAsync({ quality: 0.7 });
  return result.canceled ? null : (result.assets[0]?.uri ?? null);
}
