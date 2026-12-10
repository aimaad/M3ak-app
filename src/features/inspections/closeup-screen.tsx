// Gros plan d'un dommage (demandé par l'app) : caméra seulement, 3 000 px, avec le cadre du dommage et un rappel d'où il se trouve.
import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useLanguage } from '@/i18n/use-language';
import { getSupabase } from '@/lib/supabase';
import { safeBack } from '@/lib/navigation';

import { closeupShotCount } from './closeup-advice';
import { ShotSequence } from './shot-sequence';
import type { BBox } from '../../../supabase/functions/_shared/inspection-v2';

type Info = { zone: string; type: string; bbox: BBox | null; width: number; height: number; thumb: string | null };

export function CloseupScreen({ inspectionId, agencyId, findingId, pair = false }: { inspectionId: string; agencyId: string; findingId: string; pair?: boolean }) {
  const { t } = useLanguage();
  const [info, setInfo] = useState<Info | null>(null);

  useEffect(() => {
    (async () => {
      const supabase = getSupabase();
      const { data: f } = await supabase.from('inspection_findings').select('zone, type, bbox, photo_id').eq('id', findingId).single();
      const finding = f as { zone: string; type: string; bbox: BBox | null; photo_id: string | null };
      let thumb: string | null = null;
      let width = 4;
      let height = 3;
      if (finding.photo_id) {
        const { data: p } = await supabase.from('inspection_v2_photos').select('url, storage_bucket, width, height').eq('id', finding.photo_id).maybeSingle();
        const photo = p as { url: string; storage_bucket: string; width: number | null; height: number | null } | null;
        if (photo) {
          width = photo.width ?? 4;
          height = photo.height ?? 3;
          thumb = (await supabase.storage.from(photo.storage_bucket).createSignedUrl(photo.url, 600)).data?.signedUrl ?? null;
        }
      }
      setInfo({ zone: finding.zone, type: finding.type, bbox: finding.bbox, width, height, thumb });
    })().catch(() => setInfo({ zone: '', type: '', bbox: null, width: 4, height: 3, thumb: null }));
  }, [findingId]);

  if (!info) return null;
  const label = (prefix: string, value: string) => { const key = `${prefix}.${value}`; const text = t(key); return text === key ? value : text; };
  // Proportions du cadre = proportions du dommage repéré sur la photo d'origine (bornées pour rester utilisables).
  const aspect = info.bbox ? Math.min(3, Math.max(0.5, (info.bbox.w * info.width) / Math.max(1, info.bbox.h * info.height))) : 1.4;

  return (
    <View style={{ flex: 1 }}>
      <ShotSequence
        agencyId={agencyId}
        inspectionId={inspectionId}
        evidenceKind="closeup"
        frame={{ kind: 'box', aspect }}
        findingId={findingId}
        title={t('inspectionCloseup.title')}
        shots={[{ key: 'closeup', angle: 'autre', label: t('inspectionCloseup.intro', { damage: `${label('inspection.analysis.types', info.type)} · ${label('inspection.analysis.zonesLabel', info.zone)}` }), hint: t('inspectionCloseup.hint') },
          ...(closeupShotCount(pair) === 2 ? [{ key: 'closeup2', angle: 'autre', label: t('inspectionCloseup.secondLabel'), hint: t('inspectionCloseup.secondHint') }] : []),
        ]}
        onDone={() => safeBack()}
      />
      {info.thumb ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: 70, right: 14, width: 120, aspectRatio: info.width / info.height, borderRadius: 10, overflow: 'hidden', borderWidth: 2, borderColor: '#fff' }}>
          <Image source={{ uri: info.thumb }} style={{ width: '100%', height: '100%' }} />
          {info.bbox ? <View style={{ position: 'absolute', left: `${info.bbox.x * 100}%`, top: `${info.bbox.y * 100}%`, width: `${info.bbox.w * 100}%`, height: `${info.bbox.h * 100}%`, borderWidth: 2, borderColor: '#F5A623' }} /> : null}
          <ThemedText type="small" style={{ position: 'absolute', bottom: 2, left: 4, color: '#fff' }}>{t('inspectionCloseup.where')}</ThemedText>
        </View>
      ) : null}
    </View>
  );
}
