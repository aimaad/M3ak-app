import { Redirect } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, View } from 'react-native';

import { Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { Field } from '@/features/customers/form/form-ui';
import { BlackButton, Card, Section } from '@/features/profile/profile-ui';
import { Divider, Note, Pills, SavedLine, SettingsPage, SwitchRow } from '@/features/profile/settings-ui';
import { useMyAgency } from '@/features/agency/hooks';
import { withStage } from '@/features/inspections/inspection-stages';
import { DEFAULT_DEPARTURE_POLICY, type DeparturePolicy, type InspectionMode, type PaymentAtDeparture } from '@/features/rentals/departure-check';
import { useDeparturePolicy, useSaveDeparturePolicy } from '@/features/rentals/hooks';
import { useLanguage } from '@/i18n/use-language';

type BooleanKey =
  | 'blockDeparture'
  | 'requireCustomerIdDocument'
  | 'requireDriverLicence'
  | 'requireLicenceValidUntilEnd'
  | 'requireManualConfirmation'
  | 'requireIdAtRental'
  | 'requireLicenceAtCustomer'
  | 'allowSkipInspection'
  | 'allowDeclineAi'
  | 'captureGps';

const TOGGLES: BooleanKey[] = [
  'requireDriverLicence',
  'requireLicenceValidUntilEnd',
  'requireCustomerIdDocument',
  'requireManualConfirmation',
];

/**
 * Politique de départ : exigences de l'agence avant la remise d'un véhicule. Les valeurs proposées sont
 * des modèles d'exigences MÉTIER — l'application n'affirme aucune règle juridique : à faire valider.
 */
export default function PolitiqueDepartScreen() {
  const { t } = useLanguage();
  const agencyQuery = useMyAgency();
  const agencyId = agencyQuery.data?.agencyId;
  const policyQuery = useDeparturePolicy(agencyId);
  const save = useSaveDeparturePolicy(agencyId);
  // Modifications en cours ; tant qu'il n'y en a pas, on affiche la politique enregistrée (ou les valeurs par défaut).
  const [edits, setEdits] = useState<DeparturePolicy | null>(null);
  const [saved, setSaved] = useState(false);
  const policy = edits ?? policyQuery.data ?? DEFAULT_DEPARTURE_POLICY;

  if (agencyQuery.data && agencyQuery.data.role !== 'owner') {
    return <Redirect href="/entreprise" />;
  }

  function update<K extends keyof DeparturePolicy>(key: K, value: DeparturePolicy[K]) {
    setSaved(false);
    setEdits({ ...policy, [key]: value });
  }

  async function handleSave() {
    try {
      await save.mutateAsync(policy);
      setSaved(true);
    } catch {
      Alert.alert(t('common.appName'), t('entreprise.departurePolicy.saveError'));
    }
  }

  const sw = (key: BooleanKey) => (
    <SwitchRow key={key} label={t(`entreprise.departurePolicy.${key}.label`)} hint={t(`entreprise.departurePolicy.${key}.hint`)} value={policy[key]} onChange={(next) => update(key, next)} />
  );
  const modes = (['obligatoire', 'facultative'] as const).map((m) => ({ key: m, label: t(`entreprise.departurePolicy.inspection.${m}`) }));

  return (
    <SettingsPage title={t('entreprise.departurePolicy.title')}>
      {policyQuery.isLoading ? (
        <View className="flex-1 items-center justify-center"><ActivityIndicator color={Palette.primary} /></View>
      ) : (
        <ScrollView contentContainerStyle={{ gap: 22, paddingBottom: 48 }}>
          <View style={{ paddingHorizontal: 20 }}><Note tone="orange">{t('entreprise.departurePolicy.validationBody')}</Note></View>

          <Section title={t('entreprise.departurePolicy.requirements')}>
            <Card gap={0}>
              <SwitchRow label={t('entreprise.departurePolicy.block.label')} hint={t('entreprise.departurePolicy.block.hint')} value={policy.blockDeparture} onChange={(next) => update('blockDeparture', next)} />
              <Divider />
              {TOGGLES.map((key) => sw(key))}
            </Card>
          </Section>

          <Section title={t('entreprise.departurePolicy.inspection.title')}>
            <Card>
              {(['inspectionDepartMode', 'inspectionRetourMode'] as const).map((key) => (
                <View key={key} style={{ gap: 6 }}>
                  <Pills<InspectionMode> label={t(`entreprise.departurePolicy.inspection.${key}`)} options={modes} value={policy[key]} onChange={(mode) => update(key, mode)} />
                  <HText size={12} color={Palette.textSecondary}>{t(`entreprise.departurePolicy.inspection.${policy[key]}Hint`)}</HText>
                </View>
              ))}
              <Divider />
              {(['inspectBody', 'inspectInterior'] as const).map((key) => (
                <SwitchRow
                  key={key}
                  label={t(`entreprise.departurePolicy.stages.${key}.label`)}
                  hint={t(`entreprise.departurePolicy.stages.${key}.hint`)}
                  value={policy[key]}
                  onChange={(next) => {
                    // Au moins une partie doit rester active.
                    const changed = withStage(policy, key, next);
                    if (!changed) { Alert.alert(t('common.appName'), t('entreprise.departurePolicy.stages.lastOne')); return; }
                    setSaved(false);
                    setEdits({ ...policy, ...changed });
                  }}
                />
              ))}
            </Card>
          </Section>

          <Section title={t('entreprise.departurePolicy.paymentAtDeparture.title')}>
            <Card>
              <Pills<PaymentAtDeparture> options={(['acompte', 'total'] as const).map((r) => ({ key: r, label: t(`entreprise.departurePolicy.paymentAtDeparture.${r}`) }))} value={policy.paymentAtDeparture} onChange={(rule) => update('paymentAtDeparture', rule)} />
              <HText size={12} color={Palette.textSecondary}>{t('entreprise.departurePolicy.paymentAtDeparture.hint')}</HText>
              <Divider />
              <SwitchRow label={t('entreprise.departurePolicy.employeesCanCollect.label')} hint={t('entreprise.departurePolicy.employeesCanCollect.hint')} value={policy.employeesCanCollect} onChange={(next) => update('employeesCanCollect', next)} />
            </Card>
          </Section>

          <Section title={t('entreprise.departurePolicy.creationTitle')}>
            <Card gap={0}>
              {(['requireIdAtRental', 'requireLicenceAtCustomer', 'allowSkipInspection', 'allowDeclineAi', 'captureGps'] as const).map((key) => sw(key))}
            </Card>
          </Section>

          <Section title={t('entreprise.departurePolicy.confirmationRole.label')}>
            <Card>
              <Pills<'employee' | 'manager'> options={(['employee', 'manager'] as const).map((r) => ({ key: r, label: t(`entreprise.departurePolicy.confirmationRole.${r}`) }))} value={policy.confirmationRole} onChange={(role) => update('confirmationRole', role)} />
              <Field
                label={t('entreprise.departurePolicy.maxAdditional')}
                value={String(policy.maxAdditionalDrivers)}
                keyboardType="phone-pad"
                mono
                onChangeText={(v) => {
                  const parsed = Number(v.replace(/\D/g, ''));
                  update('maxAdditionalDrivers', Math.min(10, Number.isFinite(parsed) ? parsed : 0));
                }}
              />
            </Card>
          </Section>

          <View style={{ paddingHorizontal: 20, gap: 12 }}>
            {saved ? <SavedLine>{t('entreprise.departurePolicy.saved')}</SavedLine> : null}
            <BlackButton label={save.isPending ? t('entreprise.saving') : t('entreprise.save')} onPress={handleSave} loading={save.isPending} />
          </View>
        </ScrollView>
      )}
    </SettingsPage>
  );
}
