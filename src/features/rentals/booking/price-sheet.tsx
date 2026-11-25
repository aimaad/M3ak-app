import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/form';
import { Segmented } from '@/components/form/choices';
import { TextField } from '@/components/text-field';
import { Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

import { percentAmount, type PriceLine } from './draft';
import { ChipRow, ChoiceChip } from './ui';

type Props = {
  mode: 'remise' | 'frais' | null;
  current: PriceLine | null;
  /** Sous-total de la période : sert à convertir un pourcentage de remise en montant. */
  subtotal: number;
  onSave: (mode: 'remise' | 'frais', line: PriceLine | null) => void;
  onClose: () => void;
};

/** Petite feuille « + Remise » / « + Frais » : un montant (ou un pourcentage pour la remise) et un libellé. */
export function PriceSheet({ mode, current, subtotal, onSave, onClose }: Props) {
  if (!mode) return null;
  // La feuille repart de zéro (ou de la ligne à modifier) à chaque ouverture : elle est recréée grâce à la clé.
  return <SheetBody key={`${mode}:${current?.montant ?? ''}:${current?.libelle ?? ''}`} mode={mode} current={current} subtotal={subtotal} onSave={onSave} onClose={onClose} />;
}

function SheetBody({ mode, current, subtotal, onSave, onClose }: Props & { mode: 'remise' | 'frais' }) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const [kind, setKind] = useState<'amount' | 'percent'>('amount');
  const [value, setValue] = useState(current ? String(current.montant) : '');
  const [label, setLabel] = useState(current?.libelle ?? '');

  const number = Number(value.replace(',', '.'));
  const valid = value.trim() !== '' && Number.isFinite(number) && number > 0 && (kind === 'amount' || number <= 100);
  const amount = valid ? (kind === 'percent' ? percentAmount(subtotal, number) : Math.round(number)) : 0;
  const suggestions = mode === 'remise' ? (['loyal', 'goodwill'] as const) : (['babySeat', 'delivery', 'extraDriver'] as const);

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <View style={{ flex: 1, backgroundColor: Palette.overlay, justifyContent: 'flex-end' }}>
          <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('locations.booking.close')} />
          <View style={{ maxHeight: '90%', backgroundColor: Palette.surface, borderTopStartRadius: 28, borderTopEndRadius: 28, paddingTop: 18, paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom, 16) }}>
            <HText font="display" weight="bold" size={18} accessibilityRole="header" style={{ paddingBottom: 12 }}>
              {t(`locations.booking.sheet.${mode}.title`)}
            </HText>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14, paddingBottom: 14 }}>
              {mode === 'remise' ? (
                <Segmented
                  label={t('locations.booking.sheet.kind')}
                  value={kind}
                  options={[
                    { value: 'amount', label: t('locations.booking.sheet.amount') },
                    { value: 'percent', label: t('locations.booking.sheet.percent') },
                  ]}
                  onChange={setKind}
                />
              ) : null}
              <TextField label={t(kind === 'percent' ? 'locations.booking.sheet.percentLabel' : 'locations.booking.sheet.amountLabel')} value={value} onChangeText={setValue} keyboardType="decimal-pad" placeholder="0" />
              {kind === 'percent' && valid ? (
                <HText size={13} color={Palette.textSecondary}>
                  {t('locations.booking.sheet.equals', { amount: amount.toLocaleString('fr-FR') })}
                </HText>
              ) : null}
              <TextField label={t('locations.booking.sheet.label')} optional value={label} onChangeText={setLabel} placeholder={t(`locations.booking.sheet.${mode}.placeholder`)} maxLength={60} />
              <ChipRow>
                {suggestions.map((key) => {
                  const text = t(`locations.booking.sheet.suggestions.${key}`);
                  return <ChoiceChip key={key} label={text} selected={label === text} height={36} onPress={() => setLabel(text)} />;
                })}
              </ChipRow>
            </ScrollView>
            <View style={{ gap: 6 }}>
              <Button label={t('locations.booking.sheet.save')} disabled={!valid} disabledReason={valid ? undefined : t('locations.booking.sheet.invalid')} onPress={() => onSave(mode, { montant: amount, libelle: label.trim() })} />
              {current ? <Button label={t('locations.booking.sheet.remove')} variant="link" onPress={() => onSave(mode, null)} /> : null}
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
