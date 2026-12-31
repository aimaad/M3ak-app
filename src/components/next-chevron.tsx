import { Ionicons } from '@expo/vector-icons';

import { isRTL } from '@/i18n';
import { useLanguage } from '@/i18n/use-language';

/**
 * Chevron « suite / ouvrir » : vers la droite en français, vers la gauche en arabe (sens de lecture inversé).
 * `state` : « up » / « down » pour les lignes dépliables (haut et bas ne changent pas selon la langue).
 * À ne PAS utiliser pour le bouton retour en haut des pages, qui reste à gauche et tourné vers la gauche dans les deux langues.
 */
export function NextChevron({ size = 16, color, state = 'forward' }: { size?: number; color: string; state?: 'forward' | 'up' | 'down' }) {
  const { language } = useLanguage();
  const name = state === 'up' ? 'chevron-up' : state === 'down' ? 'chevron-down' : isRTL(language) ? 'chevron-back' : 'chevron-forward';
  return <Ionicons name={name} size={size} color={color} />;
}
