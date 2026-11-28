import { useQueryClient } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, FormField } from '@/components/form';
import { ScreenHeader } from '@/components/screen-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Brand, Palette } from '@/constants/theme';
import { useMyAgency } from '@/features/agency/hooks';
import { useDeparturePolicy } from '@/features/rentals/hooks';
import { setEmployeesCanValidate } from '@/features/return/settings-api';
import { useReturnRules, useSaveReturnRules } from '@/features/return/settings-hooks';
import { DEFAULT_RETURN_RULES, type LateMode, type ReturnRules } from '@/features/return/settings-api';
import { useLanguage } from '@/i18n/use-language';

const MODES: LateMode[] = ['hourly', 'extend', 'none'];

/** Réglages › Règles de retour (propriétaire) : que faire d'un retard ? Trois modes au choix. */
export default function ReturnRulesScreen() {
  const { t } = useLanguage();
  const agency = useMyAgency();
  const agencyId = agency.data?.agencyId;
  const rulesQuery = useReturnRules(agencyId);
  const save = useSaveReturnRules(agencyId);
  const policy = useDeparturePolicy(agencyId);
  const queryClient = useQueryClient();
  const employeesCanValidate = policy.data?.employeesCanValidateRetenue ?? true;
  async function toggleEmployees(next: boolean) {
    try { await setEmployeesCanValidate(agencyId as string, next); await queryClient.invalidateQueries({ queryKey: ['departure-policy', agencyId] }); }
    catch { Alert.alert(t('common.appName'), t('retour.rules.error')); }
  }
  const [edits, setEdits] = useState<ReturnRules | null>(null);
  const [saved, setSaved] = useState(false);
  const rules = edits ?? rulesQuery.data ?? DEFAULT_RETURN_RULES;
  const [tolerance, setTolerance] = useState<string | null>(null);
  const [rate, setRate] = useState<string | null>(null);

  if (agency.data && agency.data.role !== 'owner') return <Redirect href="/entreprise" />;
  const update = (patch: Partial<ReturnRules>) => { setSaved(false); setEdits({ ...rules, ...patch }); };

  async function submit() {
    const toleranceValue = Number(tolerance ?? rules.toleranceMinutes);
    const rateValue = Number((rate ?? String(rules.feePerHour)).replace(',', '.'));
    if (!Number.isFinite(toleranceValue) || toleranceValue < 0 || !Number.isFinite(rateValue) || rateValue < 0) { Alert.alert(t('common.appName'), t('retour.rules.error')); return; }
    try { await save.mutateAsync({ ...rules, toleranceMinutes: toleranceValue, feePerHour: rateValue }); setSaved(true); }
    catch { Alert.alert(t('common.appName'), t('retour.rules.error')); }
  }

  return (
    <ThemedView className="flex-1">
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <ScreenHeader title={t('retour.rules.title')} subtitle={t('retour.rules.subtitle')} showBack />
        {rulesQuery.isLoading ? <View className="flex-1 items-center justify-center"><ActivityIndicator color={Palette.primary} /></View> : (
          <ScrollView contentContainerClassName="gap-4 px-6 pb-10" keyboardShouldPersistTaps="handled">
            <View className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4">
              <View className="flex-1"><ThemedText type="smallBold">{t('retour.rules.employeesValidate')}</ThemedText><ThemedText type="small" themeColor="textSecondary">{t('retour.rules.employeesValidateHint')}</ThemedText></View>
              <Switch value={employeesCanValidate} onValueChange={(v) => void toggleEmployees(v)} trackColor={{ true: Brand.orange, false: '#C9CDCE' }} accessibilityLabel={t('retour.rules.employeesValidate')} />
            </View>
            <ThemedText type="smallBold">{t('retour.rules.lateTitle')}</ThemedText>
            {MODES.map((mode) => (
              <Pressable key={mode} onPress={() => update({ lateMode: mode })} accessibilityRole="radio" accessibilityState={{ selected: rules.lateMode === mode }} className="gap-1 rounded-2xl border border-border bg-card p-4" style={rules.lateMode === mode ? { borderColor: Brand.orange } : undefined}>
                <View className="flex-row items-center gap-3">
                  <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: rules.lateMode === mode ? Brand.orange : Palette.border, backgroundColor: rules.lateMode === mode ? Brand.orange : 'transparent' }} />
                  <ThemedText type="smallBold">{t(`retour.rules.modes.${mode}`)}</ThemedText>
                </View>
                <ThemedText type="small" themeColor="textSecondary">{t(`retour.rules.modeHints.${mode}`)}</ThemedText>
              </Pressable>
            ))}

            {rules.lateMode !== 'none' ? (
              <FormField label={t('retour.rules.tolerance')} value={tolerance ?? String(rules.toleranceMinutes)} onChangeText={(v) => { setSaved(false); setTolerance(v.replace(/\D/g, '')); }} keyboardType="number-pad" unit="min" />
            ) : null}
            {rules.lateMode === 'hourly' ? (
              <>
                <FormField label={t('retour.rules.perHour')} value={rate ?? String(rules.feePerHour)} onChangeText={(v) => { setSaved(false); setRate(v.replace(/[^\d.,]/g, '')); }} keyboardType="decimal-pad" unit="MAD" />
                <View className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4">
                  <View className="flex-1"><ThemedText type="smallBold">{t('retour.rules.cap')}</ThemedText><ThemedText type="small" themeColor="textSecondary">{t('retour.rules.capHint')}</ThemedText></View>
                  <Switch value={rules.capToDay} onValueChange={(v) => update({ capToDay: v })} trackColor={{ true: Brand.orange, false: '#C9CDCE' }} accessibilityLabel={t('retour.rules.cap')} />
                </View>
              </>
            ) : null}
            {rules.lateMode === 'extend' ? (
              <View className="gap-2">
                <ThemedText type="small" themeColor="textSecondary">{t('retour.rules.extensionHint')}</ThemedText>
                {([false, true] as const).map((prorata) => (
                  <Pressable key={String(prorata)} onPress={() => update({ extensionProrata: prorata })} accessibilityRole="radio" accessibilityState={{ selected: rules.extensionProrata === prorata }} className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4" style={rules.extensionProrata === prorata ? { borderColor: Brand.orange } : undefined}>
                    <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: rules.extensionProrata === prorata ? Brand.orange : Palette.border, backgroundColor: rules.extensionProrata === prorata ? Brand.orange : 'transparent' }} />
                    <ThemedText type="small">{t(prorata ? 'retour.rules.prorata' : 'retour.rules.fullDay')}</ThemedText>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {saved ? <ThemedText type="small" style={{ color: Palette.success }}>{t('retour.rules.saved')}</ThemedText> : null}
            <Button label={t('retour.rules.save')} loading={save.isPending} onPress={submit} />
          </ScrollView>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}
