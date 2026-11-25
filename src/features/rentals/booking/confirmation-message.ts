import { toWhatsappNumber } from '@/features/inspections/report';

type Translate = (key: string, options?: Record<string, unknown>) => string;

export type ConfirmationInput = {
  agencyName: string;
  customerName: string;
  numero: string;
  vehicleName: string;
  /** Numéro de plaque seul : la plaque s'écrit « Plaque 5002 », jamais « 5002 | د | 25 » (l'ordre s'inverse en arabe). */
  plateNumber: string;
  start: string;
  end: string;
  place: string | null;
  pending: boolean;
  /** Langue du message (celle du client). */
  locale: string;
  t: Translate;
};

const formatDate = (iso: string, locale: string) =>
  new Date(iso).toLocaleString(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Message de confirmation envoyé au client : court, sans aucun montant. */
export function confirmationMessage(input: ConfirmationInput): string {
  const { t } = input;
  return [
    t('locations.booking.whatsapp.greeting', { name: input.customerName, agency: input.agencyName }),
    t(input.pending ? 'locations.booking.whatsapp.pending' : 'locations.booking.whatsapp.confirmed', { numero: input.numero }),
    t('locations.booking.whatsapp.vehicle', { vehicle: input.vehicleName, plate: input.plateNumber }),
    t('locations.booking.whatsapp.start', { date: formatDate(input.start, input.locale) }),
    t('locations.booking.whatsapp.end', { date: formatDate(input.end, input.locale) }),
    ...(input.place ? [t('locations.booking.whatsapp.place', { place: input.place })] : []),
    t('locations.booking.whatsapp.thanks'),
  ].join('\n');
}

/** Lien WhatsApp vers le client (`wa.me`), ou sans numéro si le client n'en a pas : l'utilisateur choisit alors le contact. */
export function whatsappLink(phone: string | null | undefined, message: string): string {
  return `https://wa.me/${toWhatsappNumber(phone) ?? ''}?text=${encodeURIComponent(message)}`;
}

/** Langue du message : celle du client (la darija s'écrit en arabe), sinon celle de l'application. */
export function messageLanguage(preferred: string | null | undefined, appLanguage: string): 'fr' | 'ar' {
  if (preferred === 'ar' || preferred === 'darija') return 'ar';
  if (preferred === 'fr') return 'fr';
  return appLanguage === 'ar' ? 'ar' : 'fr';
}
