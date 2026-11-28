import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { equipmentName } from '@/features/return/flow';
import { useLanguage } from '@/i18n/use-language';

import { accessoryLineTotal, maxQuantity, withQuantity, type AccessorySelection, type RentableAccessory } from '../accessories-logic';
import { WhiteCard } from './ui';

type Props = {
  items: RentableAccessory[];
  selection: AccessorySelection;
  onChange: (next: AccessorySelection) => void;
  days: number;
  /** Propriétaire et responsable : voient les prix. L'employé choisit sans en voir un seul (le serveur calcule). */
  canSeePrices: boolean;
  money: (value: number) => string;
};

/** « + Accessoires » : puces (siège bébé, GPS…) et quantité ; le prix par jour n'apparaît que pour le propriétaire. */
export function AccessoriesSection({ items, selection, onChange, days, canSeePrices, money }: Props) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(Object.keys(selection).length > 0);
  if (items.length === 0) return null;
  const chosen = items.filter((item) => (selection[item.key] ?? 0) > 0);

  const stepper = (item: RentableAccessory) => {
    const quantity = selection[item.key] ?? 0;
    const cap = maxQuantity(item.available);
    const button = (symbol: string, label: string, next: number, disabled: boolean) => (
      <Pressable onPress={() => onChange(withQuantity(selection, item.key, next, item.available))} disabled={disabled} accessibilityRole="button" accessibilityLabel={`${label} — ${equipmentName(item, t)}`} accessibilityState={{ disabled }} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: Palette.surface, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : 1 }}>
          <HText size={18}>{symbol}</HText>
        </View>
      </Pressable>
    );
    return (
      <View key={item.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <HText weight="semibold" size={14} numberOfLines={1}>
            {equipmentName(item, t)}
          </HText>
          {canSeePrices && item.dailyPrice !== null ? (
            <HText size={12} color={Palette.textSecondary}>
              {`${t('locations.booking.accessories.line', { name: '', qty: quantity > 1 ? ` ×${quantity}` : '', count: days }).trim()} = ${money(accessoryLineTotal(item.dailyPrice, quantity, days))}`}
            </HText>
          ) : null}
        </View>
        {button('−', '−', quantity - 1, quantity <= 0)}
        <HText weight="bold" size={15} style={{ minWidth: 18, textAlign: 'center' }}>
          {String(quantity)}
        </HText>
        {button('+', '+', quantity + 1, quantity >= cap)}
      </View>
    );
  };

  return (
    <WhiteCard padding={16}>
      <View style={{ gap: 10 }}>
        <Pressable onPress={() => setOpen((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
          <HText weight="bold" size={15}>
            {open || chosen.length > 0 ? t('locations.booking.accessories.title') : t('locations.booking.accessories.add')}
          </HText>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={Palette.textSecondary} />
        </Pressable>
        {open ? (
          <>
            <HText size={12} color={Palette.textSecondary}>
              {t('locations.booking.accessories.hint')}
            </HText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {items.map((item) => {
                const quantity = selection[item.key] ?? 0;
                const soldOut = maxQuantity(item.available) === 0 && quantity === 0;
                return (
                  <Pressable key={item.key} disabled={soldOut} onPress={() => onChange(quantity > 0 ? withQuantity(selection, item.key, 0, item.available) : withQuantity(selection, item.key, 1, item.available))} accessibilityRole="button" accessibilityState={{ selected: quantity > 0, disabled: soldOut }} style={{ minHeight: 44, justifyContent: 'center' }}>
                    <View style={{ minHeight: 36, borderRadius: 18, borderWidth: 1, borderColor: quantity > 0 ? Brand.orange : Palette.border, backgroundColor: quantity > 0 ? Brand.orange : Palette.surface, paddingHorizontal: 14, justifyContent: 'center', opacity: soldOut ? 0.45 : 1 }}>
                      <HText weight="semibold" size={13} color={quantity > 0 ? Brand.white : undefined}>
                        {`${equipmentName(item, t)}${quantity > 1 ? ` ×${quantity}` : ''}${soldOut ? ` · ${t('locations.booking.accessories.outOfStock')}` : item.available !== null && quantity === 0 ? ` · ${t('locations.booking.accessories.stockLeft', { count: item.available })}` : ''}`}
                      </HText>
                    </View>
                  </Pressable>
                );
              })}
            </View>
            {chosen.map(stepper)}
          </>
        ) : null}
      </View>
    </WhiteCard>
  );
}
