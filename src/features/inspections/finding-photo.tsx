// Photo d'un dommage proposé par l'IA, avec le dommage ENTOURÉ : l'employé vérifie à l'œil avant de confirmer ou de décliner.
import { useQuery } from '@tanstack/react-query';
import { Image, View } from 'react-native';

import { useLanguage } from '@/i18n/use-language';

import type { BBox } from '../../../supabase/functions/_shared/inspection-v2';
import { boxStyle } from './finding-box';
import { loadFindingPhoto } from './v2-api';

export function FindingPhoto({ photoId, bbox }: { photoId: string; bbox: BBox | null }) {
  const { t } = useLanguage();
  const query = useQuery({ queryKey: ['finding-photo', photoId], queryFn: () => loadFindingPhoto(photoId), staleTime: 10 * 60 * 1000 });
  const photo = query.data;
  if (!photo) return null;
  return (
    <View accessible accessibilityLabel={t('inspectionMap.photoLabel')} style={{ width: '100%', aspectRatio: photo.width / photo.height, borderRadius: 12, overflow: 'hidden' }}>
      <Image source={{ uri: photo.url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
      {bbox ? <View testID="finding-box" pointerEvents="none" style={{ position: 'absolute', ...boxStyle(bbox), borderWidth: 3, borderColor: '#F5A623', borderRadius: 6 }} /> : null}
    </View>
  );
}
