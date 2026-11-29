// Récupération des photos de départ (liens signés temporaires) pour le calque du retour. Toute erreur ou absence de réseau = aucun calque, jamais de blocage.
import { getSupabase } from '@/lib/supabase';

import type { LiveAngle } from './angles';
import { pickReferencePhotos, type ReferencePhoto } from './reference';

export type ReferenceUrls = Partial<Record<LiveAngle, string>>;

export async function fetchDepartureReferences(rentalId: string): Promise<ReferenceUrls> {
  try {
    const supabase = getSupabase();
    const { data: inspection } = await supabase.from('inspections').select('id').eq('rental_id', rentalId).in('type', ['depart', 'reference']).eq('version', 2).order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (!inspection) return {};
    const { data: rows, error } = await supabase.from('inspection_v2_photos').select('angle, kind, seq, validation, url, storage_bucket').eq('inspection_id', (inspection as { id: string }).id);
    if (error || !rows) return {};
    const photos: ReferencePhoto[] = (rows as Record<string, unknown>[]).map((r) => ({ angle: r.angle as string, kind: r.kind as string, seq: r.seq as number, validation: r.validation as ReferencePhoto['validation'], url: r.url as string, storageBucket: r.storage_bucket as string }));
    const picked = pickReferencePhotos(photos);
    const urls: ReferenceUrls = {};
    await Promise.all(Object.entries(picked).map(async ([angle, photo]) => {
      const signed = await supabase.storage.from(photo.storageBucket).createSignedUrl(photo.url, 3600);
      if (signed.data?.signedUrl) urls[angle as LiveAngle] = signed.data.signedUrl;
    }));
    return urls;
  } catch {
    return {};
  }
}
