import { Ionicons } from '@expo/vector-icons';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Brand } from '@/constants/theme';
import { useAgencyDetails, useMyAgency, useUpdateAgencyDetails } from '@/features/agency/hooks';
import {
  cleanPhone,
  mustCompleteSetup,
  SETUP_STEPS,
  setupValuesOf,
  validateSetupStep,
  type SetupErrors,
  type SetupField,
  type SetupValues,
} from '@/features/agency/setup';
import { signOut } from '@/features/auth/api';
import { Field } from '@/features/customers/form/form-ui';
import { HText } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

const ICONS = { intro: 'business-outline', identity: 'storefront-outline', contact: 'call-outline', address: 'location-outline', done: 'checkmark-circle' } as const;
const ORANGE = '#EC7A45';
const KEYBOARDS: Partial<Record<SetupField, 'phone-pad' | 'email-address'>> = { telephone: 'phone-pad', email: 'email-address' };

/**
 * Configuration obligatoire d'une nouvelle agence : le propriétaire remplit quelques champs (nom, ville, téléphone, e-mail, adresse)
 * avant de pouvoir utiliser l'app. Écrans plein écran, un sujet par écran : présentation, 3 étapes, puis « Votre agence est prête ».
 * Les managers et employés ne passent jamais ici ; les barrières sont dans `(tabs)/_layout.tsx`.
 */
export default function ConfigurationAgenceScreen() {
  const { t } = useLanguage();
  const membership = useMyAgency();
  const agencyId = membership.data?.agencyId;
  const role = membership.data?.role;
  const detailsQuery = useAgencyDetails(role === 'owner' ? agencyId : undefined);
  const update = useUpdateAgencyDetails();

  const [stage, setStage] = useState<'intro' | number | 'done'>('intro');
  const [values, setValues] = useState<SetupValues | null>(null);
  const [errors, setErrors] = useState<SetupErrors>({});
  const [saveError, setSaveError] = useState(false);

  const details = detailsQuery.data;
  const form = values ?? setupValuesOf(details);

  if (membership.isSuccess && (!membership.data || role !== 'owner')) return <Redirect href="/accueil" />;
  if (detailsQuery.isSuccess && stage !== 'done' && !mustCompleteSetup(role, details)) return <Redirect href="/accueil" />;

  const loading = !details;
  const step = typeof stage === 'number' ? SETUP_STEPS[stage] : null;
  const total = SETUP_STEPS.length;

  function change(field: SetupField, text: string) {
    setValues({ ...form, [field]: text });
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function next() {
    if (typeof stage !== 'number' || !step || !details || !agencyId) return;
    const found = validateSetupStep(step.key, form);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    if (stage < total - 1) {
      setStage(stage + 1);
      return;
    }
    setSaveError(false);
    try {
      await update.mutateAsync({
        agencyId,
        input: {
          nom: form.nom.trim(),
          raisonSociale: details.raisonSociale,
          email: form.email.trim(),
          telephone: cleanPhone(form.telephone),
          adresse: form.adresse.trim(),
          ville: form.ville.trim(),
          pays: details.pays,
          devise: details.devise,
        },
      });
      setStage('done');
    } catch (error) {
      console.error('Échec de la configuration de l\'agence :', error);
      setSaveError(true);
    }
  }

  const iconKey = stage === 'intro' ? 'intro' : stage === 'done' ? 'done' : (step?.key ?? 'intro');
  const primary = (label: string, onPress: () => void, busy = false) => (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, backgroundColor: pressed ? Brand.orange : ORANGE, opacity: busy ? 0.7 : 1 })}>
      {busy ? <ActivityIndicator color={Brand.white} /> : <HText weight="bold" size={16} color={Brand.white}>{label}</HText>}
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: Brand.graphite }}>
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingBottom: 24, gap: 24 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {/* Progression : trois traits, orange pour les étapes atteintes */}
            <View style={{ minHeight: 44, justifyContent: 'center', gap: 8 }}>
              {step && typeof stage === 'number' ? (
                <>
                  <HText weight="semibold" size={12} color="rgba(255,255,255,0.7)">{t('agencySetup.stepOf', { current: stage + 1, total })}</HText>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {SETUP_STEPS.map((s, index) => (
                      <View key={s.key} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: index <= stage ? ORANGE : 'rgba(255,255,255,0.18)' }} />
                    ))}
                  </View>
                </>
              ) : null}
            </View>

            {loading ? (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={Brand.white} /></View>
            ) : (
              <>
                <View style={{ alignItems: 'center', gap: 14 }}>
                  <View style={{ width: 112, height: 112, borderRadius: 56, borderWidth: 3, borderColor: ORANGE, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(236,122,69,0.12)' }}>
                    <Ionicons name={ICONS[iconKey]} size={52} color={Brand.white} />
                  </View>
                  <HText font="display" weight="bold" size={26} color={Brand.white} style={{ textAlign: 'center' }} accessibilityRole="header">
                    {stage === 'intro' ? t('agencySetup.introTitle') : stage === 'done' ? t('agencySetup.doneTitle') : t(`agencySetup.steps.${step?.key}.title`)}
                  </HText>
                  <HText size={15} color="rgba(255,255,255,0.8)" style={{ textAlign: 'center' }}>
                    {stage === 'intro' ? t('agencySetup.introBody') : stage === 'done' ? t('agencySetup.doneBody') : t(`agencySetup.steps.${step?.key}.hint`)}
                  </HText>
                </View>

                {step ? (
                  <View style={{ borderRadius: 28, backgroundColor: Brand.white, padding: 18, gap: 14 }}>
                    {step.fields.map((field) => (
                      <Field
                        key={field}
                        label={t(`agencySetup.fields.${field}`)}
                        required
                        value={form[field]}
                        onChangeText={(text) => change(field, text)}
                        placeholder={t(`agencySetup.fields.${field}Placeholder`)}
                        error={errors[field] ? t(`agencySetup.errors.${errors[field]}`) : undefined}
                        keyboardType={KEYBOARDS[field]}
                        autoCapitalize={field === 'email' ? 'none' : 'words'}
                        mono={field === 'telephone'}
                        multiline={field === 'adresse'}
                      />
                    ))}
                    {saveError ? (
                      <View style={{ borderRadius: 14, padding: 12, backgroundColor: '#FFF3EB', borderWidth: 1, borderColor: ORANGE }}>
                        <HText weight="semibold" size={13} color="#A8431A">{t('agencySetup.saveError')}</HText>
                      </View>
                    ) : null}
                  </View>
                ) : null}

                <View style={{ flex: 1 }} />
                <View style={{ gap: 6 }}>
                  {stage === 'intro' ? primary(t('agencySetup.start'), () => setStage(0)) : null}
                  {step && typeof stage === 'number' ? primary(stage === total - 1 ? t('agencySetup.finish') : t('agencySetup.next'), () => void next(), update.isPending) : null}
                  {stage === 'done' ? primary(t('agencySetup.goOn'), () => router.replace('/accueil')) : null}
                  {typeof stage === 'number' && stage > 0 ? (
                    <Pressable onPress={() => { setErrors({}); setStage(stage - 1); }} accessibilityRole="button" style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
                      <HText weight="bold" size={14} color="rgba(255,255,255,0.8)">{t('agencySetup.back')}</HText>
                    </Pressable>
                  ) : stage === 'intro' ? (
                    <Pressable onPress={() => void signOut().then(() => router.replace('/login'))} accessibilityRole="button" style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
                      <HText weight="bold" size={14} color="rgba(255,255,255,0.7)">{t('agencySetup.signOut')}</HText>
                    </Pressable>
                  ) : <View style={{ minHeight: 48 }} />}
                </View>
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}
