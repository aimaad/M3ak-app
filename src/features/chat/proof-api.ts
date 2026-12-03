import { Linking } from 'react-native';

import { getSupabase } from '@/lib/supabase';
import { whatsappLink } from '@/features/rentals/booking/confirmation-message';
import { createReportLink } from '@/features/return/api';
import { getSignedUrl } from '@/features/storage/api';

/** Photos d'une carte « preuve » : identifiant → lien temporaire (1 h). Le droit de lecture est celui de la base (RLS) : une photo d'une autre agence ne se charge pas. */
export async function loadProofUrls(photoIds: string[]): Promise<Record<string, string>> {
  const ids = [...new Set(photoIds)].slice(0, 12);
  if (!ids.length) return {};
  const { data } = await getSupabase().from('inspection_v2_photos').select('id, url, storage_bucket').in('id', ids);
  const entries = await Promise.all(((data ?? []) as { id: string; url: string; storage_bucket: string }[]).map(async (row) => {
    const url = await getSignedUrl(row.storage_bucket, row.url).catch(() => null);
    return url ? ([row.id, url] as const) : null;
  }));
  return Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => entry !== null));
}

/** Téléphone du client de la location (lecture soumise aux mêmes droits que l'écran de la location). */
async function customerOf(rentalId: string): Promise<{ phone: string | null; name: string }> {
  const { data } = await getSupabase().from('rentals').select('customer:customers(nom_complet, telephone)').eq('id', rentalId).maybeSingle();
  const customer = (data as { customer: { nom_complet: string | null; telephone: string | null } | { nom_complet: string | null; telephone: string | null }[] | null } | null)?.customer;
  const row = Array.isArray(customer) ? customer[0] : customer;
  return { phone: row?.telephone ?? null, name: row?.nom_complet ?? '' };
}

/**
 * « Envoyer les preuves au client » : si le rapport de retour est déjà scellé par le serveur, lien sécurisé de 48 heures envoyé par WhatsApp.
 * Sinon on renvoie `needs_report` : l'écran de la retenue prépare le rapport (photos avant/après, signatures) puis l'envoie.
 */
export async function sendProofs(item: { rentalId: string | null; settlementId: string | null; reportSealed: boolean }, message: (customer: string, link: string) => string): Promise<'sent' | 'needs_report'> {
  if (!item.rentalId || !item.settlementId || !item.reportSealed) return 'needs_report';
  const [link, customer] = await Promise.all([createReportLink(item.settlementId), customerOf(item.rentalId)]);
  await Linking.openURL(whatsappLink(customer.phone, message(customer.name, link.url)));
  return 'sent';
}
