import { Alert, Pressable, View } from 'react-native';

import { Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

import { useCancelRental } from '../hooks';
import type { Rental } from '../types';
import { pendingAge } from './pending';

/**
 * Dans la liste des locations : une réservation « en attente » oubliée depuis un moment bloque la voiture. On le dit (depuis combien
 * d'heures, et quand elle sera annulée toute seule) et on propose « Annuler » en un geste, avec confirmation.
 */
export function PendingNotice({ rental, vehicleName }: { rental: Rental; vehicleName: string }) {
  const { t } = useLanguage();
  const cancel = useCancelRental();
  const age = pendingAge(rental);
  if (!age || !age.stale) return null;

  function ask() {
    Alert.alert(t('locations.booking.pending.cancelTitle'), t('locations.booking.pending.cancelBody', { vehicle: vehicleName }), [
      { text: t('locations.booking.pending.keep'), style: 'cancel' },
      {
        text: t('locations.booking.pending.cancelConfirm'),
        style: 'destructive',
        onPress: () => cancel.mutate(rental.id, { onError: () => Alert.alert(t('locations.booking.pending.cancelError')) }),
      },
    ]);
  }

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, backgroundColor: Palette.warningSoft, paddingStart: 12, paddingEnd: 4, paddingVertical: 4 }}>
      <View style={{ flex: 1, paddingVertical: 6 }}>
        <HText weight="semibold" size={12} color={Palette.warning}>
          {t('locations.booking.pending.stale', { hours: age.hours })}
        </HText>
        {age.releaseInHours !== null ? (
          <HText size={12} color={Palette.warning}>
            {t('locations.booking.pending.releaseIn', { hours: age.releaseInHours })}
          </HText>
        ) : null}
      </View>
      <Pressable onPress={ask} disabled={cancel.isPending} accessibilityRole="button" accessibilityLabel={t('locations.booking.pending.cancel')} style={{ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 }}>
        <HText weight="bold" size={13} color={Palette.error}>
          {t('locations.booking.pending.cancel')}
        </HText>
      </Pressable>
    </View>
  );
}
