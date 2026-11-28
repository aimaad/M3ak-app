import { Alert, View } from 'react-native';

import { Card } from '@/components/card';
import { ThemedText } from '@/components/themed-text';
import { equipmentName } from '@/features/return/flow';
import { useLanguage } from '@/i18n/use-language';

import { useRentableAccessories, useRentalAccessories, useSetRentalAccessory, type AccessorySelection } from './accessories';
import { AccessoriesSection } from './booking/accessories-section';
import type { Rental } from './types';

/** Modifiable tant que la voiture n'est pas partie : ensuite la liste est figée (elle sert à l'inspection et au contrat). */
const EDITABLE = ['en_attente_confirmation', 'confirmee', 'reservee'];

/** Dossier de la location : accessoires loués (quantités pour tous ; prix seulement quand le serveur les donne). */
export function RentalAccessoriesSection({ rental, canSeePrices, money }: { rental: Rental; canSeePrices: boolean; money: (value: number) => string }) {
  const { t } = useLanguage();
  const editable = EDITABLE.includes(rental.statut);
  const current = useRentalAccessories(rental.id);
  const catalog = useRentableAccessories(editable ? rental.agencyId : undefined, rental.dateDebutPrevue, rental.dateFinPrevue, rental.id);
  const setOne = useSetRentalAccessory(rental.id);
  const lines = current.data ?? [];
  const selection: AccessorySelection = Object.fromEntries(lines.map((line) => [line.key, line.quantity]));

  if (!editable && lines.length === 0) return null;

  if (!editable) {
    return (
      <Card className="gap-2">
        <ThemedText type="smallBold">{t('locations.booking.accessories.dossierTitle')}</ThemedText>
        {lines.map((line) => (
          <View key={line.key} className="flex-row justify-between">
            <ThemedText type="small">{`${equipmentName(line, t)}${line.quantity > 1 ? ` ×${line.quantity}` : ''}`}</ThemedText>
            {canSeePrices && line.lineTotal !== null ? <ThemedText type="small">{money(line.lineTotal)}</ThemedText> : null}
          </View>
        ))}
      </Card>
    );
  }

  const change = (next: AccessorySelection) => {
    const keys = new Set([...Object.keys(selection), ...Object.keys(next)]);
    for (const key of keys) {
      const quantity = next[key] ?? 0;
      if (quantity !== (selection[key] ?? 0)) setOne.mutate({ key, quantity }, { onError: () => Alert.alert(t('common.appName'), t('locations.booking.accessories.error')) });
    }
  };

  return (
    <View className="gap-2">
      {(catalog.data ?? []).length === 0 && lines.length === 0 ? null : (
        <AccessoriesSection items={catalog.data ?? []} selection={selection} onChange={change} days={rental.dureeJours ?? 1} canSeePrices={canSeePrices} money={money} />
      )}
      <ThemedText type="small" themeColor="textSecondary">{t('locations.booking.accessories.lockedHint')}</ThemedText>
    </View>
  );
}
