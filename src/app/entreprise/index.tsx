import { useAmountRights } from '@/features/agency/amount-rights';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import {
  useAgencyDetails,
  useMyAgency,
  useUpdateAgencyDetails,
} from '@/features/agency/hooks';
import {
  isAgencyDetailsFormValid,
  isAgencyFormDirty,
  toAgencyDetailsInput,
  validateAgencyDetailsForm,
  type AgencyDetailsFormValues,
} from '@/features/agency/validation';
import { useOcrSettings, useSetAiChatEnabled, useSetAiInsightsEnabled, useSetAiInspectionEnabled, useSetOcrCloudEnabled } from '@/features/ocr/hooks';
import { LogoField } from '@/features/agency/logo-field';
import { AgencyStampSettings } from '@/features/agency/stamp-settings';
import type { AgencyDetails } from '@/features/agency/types';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { useLanguage } from '@/i18n/use-language';
import { Brand, Palette } from '@/constants/theme';
import { Field } from '@/features/customers/form/form-ui';
import { HText } from '@/features/dashboard/home-ui';
import { ActionRow, BlackButton, Card, PageHeader, Section } from '@/features/profile/profile-ui';

function valuesFromDetails(details: AgencyDetails): AgencyDetailsFormValues {
  return {
    nom: details.nom,
    raisonSociale: details.raisonSociale ?? '',
    email: details.email ?? '',
    telephone: details.telephone ?? '',
    adresse: details.adresse ?? '',
    ville: details.ville ?? '',
    pays: details.pays,
    devise: details.devise,
  };
}

export default function EntrepriseScreen() {
  const { t } = useLanguage();
  const membershipQuery = useMyAgency();
  const agencyId = membershipQuery.data?.agencyId;
  const isOwner = membershipQuery.data?.role === 'owner';
  const detailsQuery = useAgencyDetails(agencyId);

  const isLoading = membershipQuery.isLoading || detailsQuery.isLoading;
  const isError = membershipQuery.isError || detailsQuery.isError;

  return (
    <ThemedView className="flex-1" style={{ backgroundColor: '#F2F2F0' }}>
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <PageHeader title={t('entreprise.title')} />

        {isLoading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color={Palette.primary} />
          </View>
        ) : isError || !agencyId || !detailsQuery.data ? (
          <View className="flex-1 items-center justify-center px-8">
            <ThemedText type="default" themeColor="textSecondary" className="text-center">
              {t('entreprise.loadError')}
            </ThemedText>
          </View>
        ) : (
          <EntrepriseForm
            agencyId={agencyId}
            isOwner={isOwner}
            details={detailsQuery.data}
          />
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

/** Une ligne « interrupteur » de l'IA : titre court, interrupteur sur la même ligne ; le propriétaire seul peut le changer. */
function AiSwitch({ title, value, available, isOwner, pending, confirmTitle, confirmBody, enableLabel, onSet }: {
  title: string; value: boolean; available: boolean; isOwner: boolean; pending: boolean;
  confirmTitle: string; confirmBody: string; enableLabel: string; onSet: (next: boolean) => void;
}) {
  const { t } = useLanguage();
  function toggle(next: boolean) {
    if (!next) {
      onSet(false);
      return;
    }
    Alert.alert(confirmTitle, confirmBody, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: enableLabel, onPress: () => onSet(true) },
    ]);
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48, opacity: available ? 1 : 0.5 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <HText weight="bold" size={14} color={Brand.graphite}>{title}</HText>
        {!available ? <HText size={12} color={Palette.textSecondary}>{t('entreprise.ai.unavailable')}</HText> : null}
      </View>
      <Switch value={value && available} onValueChange={toggle} disabled={!available || !isOwner || pending} trackColor={{ true: '#CA531D', false: '#D9D9D6' }} thumbColor="#FFFFFF" />
    </View>
  );
}

function AiSettings({ agencyId, isOwner }: { agencyId: string; isOwner: boolean }) {
  const { t } = useLanguage();
  const { settings } = useOcrSettings();
  const ocr = useSetOcrCloudEnabled(agencyId);
  const inspection = useSetAiInspectionEnabled(agencyId);
  const insights = useSetAiInsightsEnabled(agencyId);
  const chat = useSetAiChatEnabled(agencyId);
  const fail = () => Alert.alert(t('common.appName'), t('ocr.settingsError'));
  const ok = settings.cloudAvailable;
  return (
    <Section title={t('entreprise.ai.title')}>
      <Card gap={2}>
        <AiSwitch title={t('ocr.settingsTitle')} value={settings.cloudEnabled} available={ok} isOwner={isOwner} pending={ocr.isPending} confirmTitle={t('ocr.enableConfirmTitle')} confirmBody={t('ocr.enableConfirmBody')} enableLabel={t('ocr.enable')} onSet={(v) => ocr.mutate(v, { onError: fail })} />
        <AiSwitch title={t('ocr.inspection.title')} value={settings.inspectionEnabled} available={ok} isOwner={isOwner} pending={inspection.isPending} confirmTitle={t('ocr.inspection.confirmTitle')} confirmBody={t('ocr.inspection.confirmBody')} enableLabel={t('ocr.inspection.enable')} onSet={(v) => inspection.mutate(v, { onError: fail })} />
        <AiSwitch title={t('ocr.insights.title')} value={settings.insightsEnabled} available={ok} isOwner={isOwner} pending={insights.isPending} confirmTitle={t('ocr.insights.confirmTitle')} confirmBody={t('ocr.insights.confirmBody')} enableLabel={t('ocr.insights.enable')} onSet={(v) => insights.mutate(v, { onError: fail })} />
        <AiSwitch title={t('ocr.chat.title')} value={settings.chatEnabled} available={ok} isOwner={isOwner} pending={chat.isPending} confirmTitle={t('ocr.chat.confirmTitle')} confirmBody={t('ocr.chat.confirmBody')} enableLabel={t('ocr.chat.enable')} onSet={(v) => chat.mutate(v, { onError: fail })} />
        {ok && settings.inspectionEnabled ? <ActionRow icon="flask-outline" label={t('aiLab.title')} onPress={() => router.push('/entreprise/test-ia')} /> : null}
      </Card>
    </Section>
  );
}

function ReadOnlyRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48, borderBottomWidth: last ? 0 : 1, borderBottomColor: '#EEEEEC' }}>
      <HText size={13} color={Palette.textSecondary}>{label}</HText>
      <HText weight="bold" size={14} color={Brand.graphite} style={{ flexShrink: 1, textAlign: 'right' }}>{value || '—'}</HText>
    </View>
  );
}

function EntrepriseForm({ agencyId, isOwner, details }: { agencyId: string; isOwner: boolean; details: AgencyDetails }) {
  const { t } = useLanguage();
  const role = useMyAgency().data?.role;
  const amountRights = useAmountRights();
  const updateDetails = useUpdateAgencyDetails();

  const [values, setValues] = useState<AgencyDetailsFormValues>(() => valuesFromDetails(details));
  const [touched, setTouched] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const errors = validateAgencyDetailsForm(values);

  function update<K extends keyof AgencyDetailsFormValues>(key: K, value: AgencyDetailsFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
    setFeedback(null);
  }

  async function handleSave(): Promise<boolean> {
    setTouched(true);
    setFeedback(null);
    if (!isAgencyDetailsFormValid(errors)) return false;
    try {
      await updateDetails.mutateAsync({ agencyId, input: toAgencyDetailsInput(values) });
      setFeedback({ type: 'success', message: t('entreprise.saveSuccess') });
      return true;
    } catch {
      setFeedback({ type: 'error', message: t('entreprise.saveError') });
      return false;
    }
  }

  // Avertit avant de quitter avec des modifications non enregistrées (propriétaire seulement : seul lui peut modifier).
  const dirty = isOwner && isAgencyFormDirty(values, valuesFromDetails(details));
  useUnsavedChangesGuard(dirty, handleSave);
  const err = (code: string | undefined) => (touched && code ? t(`entreprise.errors.${code}`) : undefined);

  return (
    <ScrollView contentContainerStyle={{ gap: 22, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <View style={{ paddingHorizontal: 20 }}>
        <Card>
          <LogoField agencyId={agencyId} logoPath={details.logoUrl} canEdit={isOwner} initial={values.nom.charAt(0).toUpperCase() || '?'} />
        </Card>
      </View>

      <Section title={t('entreprise.sections.info')}>
        <Card>
          {isOwner ? (
            <>
              <Field label={t('entreprise.fields.nom')} required value={values.nom} onChangeText={(v) => update('nom', v)} error={err(errors.nom)} />
              <Field label={t('entreprise.fields.raisonSociale')} value={values.raisonSociale} onChangeText={(v) => update('raisonSociale', v)} />
              <Field label={t('entreprise.fields.telephone')} value={values.telephone} onChangeText={(v) => update('telephone', v)} keyboardType="phone-pad" mono />
              <Field label={t('entreprise.fields.email')} value={values.email} onChangeText={(v) => update('email', v)} keyboardType="email-address" autoCapitalize="none" error={err(errors.email)} />
              <Field label={t('entreprise.fields.adresse')} value={values.adresse} onChangeText={(v) => update('adresse', v)} />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Field flex label={t('entreprise.fields.ville')} value={values.ville} onChangeText={(v) => update('ville', v)} />
                <Field flex label={t('entreprise.fields.pays')} value={values.pays} onChangeText={(v) => update('pays', v)} />
              </View>
              <Field label={t('entreprise.fields.devise')} value={values.devise} onChangeText={(v) => update('devise', v)} />
              {feedback ? <HText size={13} weight="bold" color={feedback.type === 'success' ? Brand.graphite : '#A8431A'}>{feedback.message}</HText> : null}
              {dirty ? <BlackButton label={updateDetails.isPending ? t('entreprise.saving') : t('entreprise.save')} onPress={handleSave} loading={updateDetails.isPending} /> : null}
            </>
          ) : (
            <View>
              <ReadOnlyRow label={t('entreprise.fields.nom')} value={values.nom} />
              <ReadOnlyRow label={t('entreprise.fields.telephone')} value={values.telephone} />
              <ReadOnlyRow label={t('entreprise.fields.email')} value={values.email} />
              <ReadOnlyRow label={t('entreprise.fields.adresse')} value={values.adresse} />
              <ReadOnlyRow label={t('entreprise.fields.ville')} value={values.ville} last />
            </View>
          )}
        </Card>
      </Section>

      {isOwner || role === 'manager' || amountRights.canSee ? (
        <Section title={t('entreprise.sections.settings')}>
          <Card gap={4}>
            {isOwner ? <ActionRow icon="document-text-outline" label={t('contractTemplate.open')} onPress={() => router.push('/entreprise/editeur-contrat')} /> : null}
            {isOwner || role === 'manager' ? <ActionRow icon="options-outline" label={t('dueRules.open')} onPress={() => router.push('/entreprise/echeances')} /> : null}
            {isOwner ? <ActionRow icon="shield-checkmark-outline" label={t('entreprise.departurePolicy.open')} onPress={() => router.push('/entreprise/depart')} /> : null}
            {isOwner ? <ActionRow icon="time-outline" label={t('retour.rules.open')} onPress={() => router.push('/entreprise/retour')} /> : null}
            {amountRights.canSee ? <ActionRow icon="pricetags-outline" label={t('retour.equipmentSettings.open')} onPress={() => router.push('/entreprise/equipements')} /> : null}
            {isOwner ? <ActionRow icon="reader-outline" label={t('entreprise.journal')} onPress={() => router.push('/journal')} /> : null}
          </Card>
        </Section>
      ) : null}

      <View style={{ paddingHorizontal: 20 }}>
        <AgencyStampSettings key={`${details.stampPath ?? ''}|${JSON.stringify(details.stampConfig)}`} agencyId={agencyId} isOwner={isOwner} details={details} />
      </View>

      <AiSettings agencyId={agencyId} isOwner={isOwner} />

      {!isOwner ? <HText size={12} color={Palette.textSecondary} style={{ textAlign: 'center', paddingHorizontal: 24 }}>{t('entreprise.readOnlyHint')}</HText> : null}
    </ScrollView>
  );
}
