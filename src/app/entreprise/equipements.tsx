import { Redirect } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, Switch, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form';
import { ScreenHeader } from '@/components/screen-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Brand, Palette } from '@/constants/theme';
import { useAmountRights } from '@/features/agency/amount-rights';
import { useMyAgency } from '@/features/agency/hooks';
import { equipmentName } from '@/features/return/flow';
import type { EquipmentCategory, EquipmentItem } from '@/features/return/settings-api';
import { useEquipmentSettings, useTariff } from '@/features/return/settings-hooks';
import { CAR_CATEGORIES, DEFAULT_COEFFICIENTS, SEVERITY_LIST, TARIFF_CELLS, cellKey, indexTariff, monthLabel, type ReferenceCell } from '@/features/return/tariff';
import { useVehicles } from '@/features/vehicles/hooks';
import { displayName } from '@/features/vehicles/detail/names';
import { isolatePlate } from '@/features/vehicles/plate-bidi';
import { useLanguage } from '@/i18n/use-language';

const CATEGORIES: EquipmentCategory[] = ['securite', 'roue_outillage', 'cles_papiers', 'interieur', 'accessoires_loues', 'autre'];

/** Champ de prix : se range dès que la saisie est terminée. */
function PriceInput({ value, placeholder, onCommit, readOnly }: { value: number | null; placeholder?: string; onCommit: (amount: number | null) => void; readOnly?: boolean }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <TextInput
      value={text ?? (value === null ? '' : String(value))}
      onChangeText={(v) => setText(v.replace(/[^\d.,]/g, ''))}
      onEndEditing={() => {
        const raw = (text ?? '').trim();
        setText(null);
        if (raw === '') { if (value !== null) onCommit(null); return; }
        const n = Number(raw.replace(',', '.'));
        if (Number.isFinite(n) && n >= 0 && n !== value) onCommit(n);
      }}
      editable={!readOnly}
      keyboardType="decimal-pad"
      placeholder={placeholder}
      placeholderTextColor={Palette.textSecondary}
      className="min-w-[84px] rounded-xl border border-border px-3 py-2 text-right"
      style={{ color: Palette.textPrimary, opacity: readOnly ? 0.6 : 1 }}
    />
  );
}

/** Réglages › Équipements et barème (propriétaire, ou toute personne autorisée à voir/modifier les montants ; lecture seule sans le droit de modifier) : liste des équipements, prix, prix de la clé par véhicule, barème des dommages. */
export default function EquipmentSettingsScreen() {
  const { t, language } = useLanguage();
  const agency = useMyAgency();
  const rights = useAmountRights();
  const readOnly = !rights.canEdit;
  const agencyId = agency.data?.agencyId;
  const eq = useEquipmentSettings(agencyId);
  const tariff = useTariff(agencyId);
  const tariffByCell = indexTariff(tariff.list.data ?? []);
  const referenceByCell = indexTariff(tariff.reference.data ?? []);
  const vehicles = useVehicles().data ?? [];
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');

  if (rights.ready && !rights.canSee) return <Redirect href="/entreprise" />;
  const fail = () => Alert.alert(t('common.appName'), t('retour.equipmentSettings.error'));
  const items = eq.list.data ?? [];

  async function addItem() {
    const n = Number(price.replace(',', '.'));
    if (name.trim().length < 2 || !Number.isFinite(n) || n < 0) return;
    try { await eq.add.mutateAsync({ label: name.trim(), price: n }); setAdding(false); setName(''); setPrice(''); } catch { fail(); }
  }
  const confirmAction = (title: string, body: string, confirm: string, run: () => Promise<unknown>) =>
    Alert.alert(title, body, [{ text: t('common.cancel'), style: 'cancel' }, { text: confirm, onPress: () => void run().catch(fail) }]);
  const showReference = (ref: ReferenceCell) => {
    const place = ref.scope === 'ville' ? t('retour.tariff.scopeCity') : t('retour.tariff.scopeNational');
    // Une estimation faite à partir de prix publics en ligne n'est JAMAIS présentée comme un devis de garages.
    const first = ref.source === 'recherche_web'
      ? t('retour.tariff.sourceWeb', { month: monthLabel(ref.collectedOn, language), place })
      : t('retour.tariff.refSource', { source: ref.source === 'devis_garages' ? t('retour.tariff.sourceDevis', { count: ref.samples }) : t('retour.tariff.sourceReal', { count: ref.samples }), place, month: monthLabel(ref.collectedOn, language) });
    const lines = [first, `${t('retour.tariff.refRepair')} : ${t(`retour.tariff.repairs.${ref.repair}`)}`, `${t('retour.tariff.refMedian', { median: Math.round(ref.median).toLocaleString('fr-FR') })}`];
    if (ref.confidence === 'basse') lines.push(t('retour.tariff.lowHint'));
    if (ref.stale) lines.push(t('retour.tariff.staleHint'));
    Alert.alert(t('retour.tariff.refTitle'), lines.join('\n'));
  };
  const confirmReset = (body: string, run: () => Promise<unknown>) =>
    Alert.alert(t('retour.equipmentSettings.resetConfirmTitle'), body, [{ text: t('common.cancel'), style: 'cancel' }, { text: t('retour.equipmentSettings.confirm'), style: 'destructive', onPress: () => void run().catch(fail) }]);

  const row = (item: EquipmentItem) => (
    <View key={item.id} className="flex-row items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3" style={!item.active ? { opacity: 0.55 } : undefined}>
      <View className="flex-1">
        <ThemedText type="smallBold">{equipmentName(item, t)}</ThemedText>
        {item.essential ? null : <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 11 }}>{t('retour.equipmentSettings.active')}</ThemedText>}
      </View>
      <PriceInput readOnly={readOnly} value={item.price} onCommit={(amount) => eq.update.mutate({ id: item.id, price: amount ?? 0 }, { onError: fail })} />
      <Switch disabled={readOnly} value={item.active} onValueChange={(active) => eq.update.mutate({ id: item.id, active }, { onError: fail })} trackColor={{ true: Brand.orange, false: '#C9CDCE' }} accessibilityLabel={`${equipmentName(item, t)} — ${t('retour.equipmentSettings.active')}`} />
    </View>
  );

  return (
    <ThemedView className="flex-1">
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <ScreenHeader title={t('retour.equipmentSettings.title')} subtitle={t('retour.equipmentSettings.subtitle')} showBack />
        {eq.list.isLoading ? <View className="flex-1 items-center justify-center"><ActivityIndicator color={Palette.primary} /></View> : (
          <ScrollView contentContainerClassName="gap-3 px-6 pb-12" keyboardShouldPersistTaps="handled">
            {readOnly ? <ThemedText type="small" themeColor="textSecondary">{t('retour.equipmentSettings.readOnly')}</ThemedText> : null}
            <ThemedText type="subtitle">{t('retour.equipmentSettings.equipmentTitle')}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{t('retour.equipmentSettings.essentialNote')} · {t('retour.equipmentSettings.price')}</ThemedText>
            {CATEGORIES.map((category) => {
              const group = items.filter((i) => i.category === category);
              return group.length === 0 ? null : (
                <View key={category} className="gap-2">
                  <ThemedText type="smallBold" themeColor="textSecondary">{t(`equipmentCategories.${category}`)}</ThemedText>
                  {group.map(row)}
                </View>
              );
            })}
            {readOnly ? null : <Button variant="secondary" icon="add-circle-outline" label={t('retour.equipmentSettings.add')} onPress={() => setAdding(true)} />}

            <ThemedText type="subtitle" className="pt-4">{t('retour.equipmentSettings.rentTitle')}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{t('retour.equipmentSettings.rentHint')}</ThemedText>
            {items.filter((i) => i.active).map((item) => (
              <View key={`rent-${item.id}`} className="gap-2 rounded-2xl border border-border bg-card px-4 py-3">
                <View className="flex-row items-center gap-3">
                  <ThemedText type="smallBold" style={{ flex: 1 }}>{equipmentName(item, t)}</ThemedText>
                  <Switch disabled={readOnly} value={item.rentable} onValueChange={(rentable) => eq.update.mutate({ id: item.id, rentable }, { onError: fail })} trackColor={{ true: Brand.orange, false: '#C9CDCE' }} accessibilityLabel={`${equipmentName(item, t)} — ${t('retour.equipmentSettings.rentable')}`} />
                </View>
                {item.rentable ? (
                  <View className="flex-row items-center gap-3">
                    <ThemedText type="small" themeColor="textSecondary" style={{ flex: 1 }}>{t('retour.equipmentSettings.perDay')}</ThemedText>
                    <PriceInput readOnly={readOnly} value={item.dailyPrice} onCommit={(amount) => eq.update.mutate({ id: item.id, dailyPrice: amount ?? 0 }, { onError: fail })} />
                  </View>
                ) : null}
                {item.rentable ? (
                  <View className="flex-row items-center gap-3">
                    <ThemedText type="small" themeColor="textSecondary" style={{ flex: 1 }}>{t('retour.equipmentSettings.stock')}</ThemedText>
                    <PriceInput readOnly={readOnly} value={item.stock} placeholder={t('retour.equipmentSettings.stockUnlimited')} onCommit={(amount) => eq.update.mutate({ id: item.id, stock: amount === null ? null : Math.floor(amount) }, { onError: fail })} />
                  </View>
                ) : null}
              </View>
            ))}
            {readOnly ? null : <Button variant="link" label={t('retour.equipmentSettings.resetEquipment')} onPress={() => confirmReset(t('retour.equipmentSettings.resetEquipmentBody'), () => eq.reset.mutateAsync())} />}

            <ThemedText type="subtitle" className="pt-4">{t('retour.equipmentSettings.keyTitle')}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{t('retour.equipmentSettings.keyHint')}</ThemedText>
            {vehicles.map((vehicle) => (
              <View key={vehicle.id} className="flex-row items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3">
                <View className="flex-1"><ThemedText type="smallBold">{displayName(vehicle)}</ThemedText><ThemedText type="small" themeColor="textSecondary">{isolatePlate(vehicle.immatriculation)}</ThemedText></View>
                <PriceInput readOnly={readOnly} value={eq.keyPrices.data?.[vehicle.id] ?? null} placeholder={t('retour.equipmentSettings.keyPlaceholder')} onCommit={(amount) => eq.setKeyPrice.mutate({ vehicleId: vehicle.id, amount }, { onError: fail })} />
              </View>
            ))}

            <ThemedText type="subtitle" className="pt-4">{t('retour.tariff.title')}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{t('retour.tariff.hint')}</ThemedText>
            {readOnly ? null : (tariff.reference.data ?? []).some((cell) => cell.confidence !== 'basse') ? (
              <Button variant="secondary" icon="sparkles-outline" label={t('retour.tariff.fromReference')} onPress={() => confirmAction(t('retour.tariff.fromReferenceTitle'), t('retour.tariff.fromReferenceBody'), t('retour.tariff.fromReferenceConfirm'), () => tariff.applyReference.mutateAsync())} />
            ) : <ThemedText type="small" themeColor="textSecondary">{t('retour.tariff.noReference')}</ThemedText>}
            {!readOnly && tariff.hasPrevious.data ? <Button variant="link" label={t('retour.tariff.restore')} onPress={() => confirmAction(t('retour.tariff.restoreTitle'), t('retour.tariff.restoreBody'), t('retour.tariff.restoreConfirm'), () => tariff.restore.mutateAsync())} /> : null}
            <View className="flex-row gap-2 px-1">
              <View style={{ flex: 1 }} />
              {SEVERITY_LIST.map((s) => <ThemedText key={s} type="small" themeColor="textSecondary" style={{ width: 86, textAlign: 'right' }}>{t(`retour.equipmentSettings.severities.${s}`)}</ThemedText>)}
            </View>
            {TARIFF_CELLS.map((cell) => (
              <View key={`${cell.zone}:${cell.family}`} className="flex-row items-start gap-2 rounded-2xl border border-border bg-card px-3 py-2">
                <View style={{ flex: 1, paddingTop: 10 }}>
                  <ThemedText type="smallBold">{t(`retour.tariff.groups.${cell.zone}`)}</ThemedText>
                  {cell.zone === 'portiere' || cell.zone === 'pare_chocs' || cell.zone === 'capot' ? <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 11 }}>{t(`retour.tariff.families.${cell.family}`)}</ThemedText> : null}
                </View>
                {SEVERITY_LIST.map((severity) => {
                  const key = cellKey(cell.zone, cell.family, severity);
                  const ref = referenceByCell[key] as ReferenceCell | undefined;
                  return (
                    <View key={severity} style={{ width: 86 }}>
                      <PriceInput readOnly={readOnly} value={tariffByCell[key]?.amount ?? null} onCommit={(amount) => amount !== null && tariff.set.mutate({ zone: cell.zone, family: cell.family, severity, amount }, { onError: fail })} />
                      {ref ? (
                        <Pressable onPress={() => showReference(ref)} accessibilityRole="button" accessibilityLabel={t('retour.tariff.refTitle')} style={{ paddingVertical: 4 }}>
                          <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 10, textAlign: 'right' }}>{t('retour.tariff.refRange', { low: Math.round(ref.low).toLocaleString('fr-FR'), high: Math.round(ref.high).toLocaleString('fr-FR') })}</ThemedText>
                          {ref.confidence === 'basse' ? <ThemedText type="small" style={{ fontSize: 10, textAlign: 'right', color: Palette.warning }}>{t('retour.tariff.low')}</ThemedText> : null}
                          {ref.stale ? <ThemedText type="small" style={{ fontSize: 10, textAlign: 'right', color: Palette.warning }}>{t('retour.tariff.stale')}</ThemedText> : null}
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ))}
            {readOnly ? null : <Button variant="link" label={t('retour.equipmentSettings.resetDamage')} onPress={() => confirmReset(t('retour.equipmentSettings.resetDamageBody'), () => tariff.reset.mutateAsync())} />}

            <ThemedText type="subtitle" className="pt-4">{t('retour.tariff.coefTitle')}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">{t('retour.tariff.coefHint')}</ThemedText>
            {CAR_CATEGORIES.map((category) => (
              <View key={category} className="flex-row items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3">
                <ThemedText type="smallBold" style={{ flex: 1 }}>{t(`retour.tariff.categories.${category}`)}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">×</ThemedText>
                <PriceInput readOnly={readOnly} value={tariff.coefficients.data?.[category] ?? DEFAULT_COEFFICIENTS[category]} onCommit={(coefficient) => coefficient !== null && coefficient >= 0.5 && coefficient <= 5 && tariff.setCoefficient.mutate({ category, coefficient }, { onError: fail })} />
              </View>
            ))}
          </ScrollView>
        )}
      </SafeAreaView>

      <Modal visible={adding} transparent animationType="slide" onRequestClose={() => setAdding(false)}>
        <View className="flex-1 justify-end bg-black/40">
          <View className="gap-3 rounded-t-3xl bg-background p-5 pb-8">
            <ThemedText type="subtitle">{t('retour.equipmentSettings.add')}</ThemedText>
            <TextInput value={name} onChangeText={setName} placeholder={t('retour.equipmentSettings.addName')} placeholderTextColor={Palette.textSecondary} className="rounded-xl border border-border px-3 py-3" />
            <TextInput value={price} onChangeText={(v) => setPrice(v.replace(/[^\d.,]/g, ''))} keyboardType="decimal-pad" placeholder={t('retour.equipmentSettings.addPrice')} placeholderTextColor={Palette.textSecondary} className="rounded-xl border border-border px-3 py-3" />
            <Button label={t('retour.equipmentSettings.addConfirm')} disabled={name.trim().length < 2 || price === ''} loading={eq.add.isPending} onPress={addItem} />
            <Button variant="secondary" label={t('common.cancel')} onPress={() => setAdding(false)} />
          </View>
        </View>
      </Modal>
    </ThemedView>
  );
}
