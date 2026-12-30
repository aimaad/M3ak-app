import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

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
import { LogoField } from '@/features/agency/logo-field';
import { signOut } from '@/features/auth/api';
import { useSession } from '@/features/auth/session-context';
import { AuthButton, AuthInput, AuthLink, AuthNotice, AuthTitle, MUTED } from '@/features/auth/auth-shell';
import { StaticAuthShell } from '@/features/auth/static-shell';
import { Logo } from '@/components/logo';
import { HText } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

const FIELD_ICONS = { nom: 'storefront-outline', ville: 'business-outline', telephone: 'call-outline', email: 'mail-outline', adresse: 'location-outline' } as const;
const ORANGE = '#EC7A45';
const KEYBOARDS: Partial<Record<SetupField, 'phone-pad' | 'email-address'>> = { telephone: 'phone-pad', email: 'email-address' };

/**
 * Configuration obligatoire d'une nouvelle agence : le propriétaire remplit quelques champs (nom, ville, téléphone, e-mail, adresse)
 * avant de pouvoir utiliser l'app. Écrans plein écran, un sujet par écran : présentation, 3 étapes, puis « Votre agence est prête ».
 * Les managers et employés ne passent jamais ici ; les barrières sont dans `(tabs)/_layout.tsx`.
 */
export default function ConfigurationAgenceScreen() {
  const { t, language } = useLanguage();
  const membership = useMyAgency();
  const agencyId = membership.data?.agencyId;
  const role = membership.data?.role;
  const detailsQuery = useAgencyDetails(role === 'owner' ? agencyId : undefined);
  const update = useUpdateAgencyDetails();
  const { session } = useSession();

  const [stage, setStage] = useState<'intro' | number | 'done'>('intro');
  const [values, setValues] = useState<SetupValues | null>(null);
  const [errors, setErrors] = useState<SetupErrors>({});
  const [saveError, setSaveError] = useState(false);

  const details = detailsQuery.data;
  // L'e-mail du compte est déjà connu : on le propose dans le champ (modifiable) au lieu de le redemander.
  const base = setupValuesOf(details);
  const form = values ?? { ...base, email: base.email || (session?.user.email ?? '') };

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

  const rtl = language === 'ar';
  const busy = update.isPending;
  const primary = (label: string, onPress: () => void, isBusy = false) => <AuthButton label={label} onPress={onPress} busy={isBusy} rtl={rtl} />;
  const title = stage === 'intro' ? t('agencySetup.introTitle') : stage === 'done' ? t('agencySetup.doneTitle') : t(`agencySetup.steps.${step?.key}.title`);
  const subtitle = stage === 'intro' ? t('agencySetup.introBody') : stage === 'done' ? t('agencySetup.doneBody') : t(`agencySetup.steps.${step?.key}.hint`);

  return (
    <StaticAuthShell left={<Logo tone="light" size={54} wordSize={30} />}>
      {loading ? (
        <View style={{ paddingVertical: 40, alignItems: 'center' }}><ActivityIndicator color={Brand.white} /></View>
      ) : (
        <>
          {/* Progression : trois traits, orange pour les étapes atteintes */}
          {step && typeof stage === 'number' ? (
            <View style={{ gap: 8, marginBottom: 18 }}>
              <HText weight="semibold" size={12} color={MUTED}>{t('agencySetup.stepOf', { current: stage + 1, total })}</HText>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {SETUP_STEPS.map((s, index) => (
                  <View key={s.key} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: index <= stage ? ORANGE : 'rgba(255,255,255,0.14)' }} />
                ))}
              </View>
            </View>
          ) : null}

          <AuthTitle title={title} subtitle={subtitle} />

          {stage === 'intro' ? (
            <View style={{ gap: 10 }}>
              {SETUP_STEPS.map((item, index) => (
                <View key={item.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 16, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' }}>
                  <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(236,122,69,0.18)' }}>
                    <HText font="display" weight="bold" size={13} color={ORANGE}>{index + 1}</HText>
                  </View>
                  <HText weight="semibold" size={15} color={Brand.white} style={{ flex: 1 }}>{t(`agencySetup.steps.${item.key}.title`)}</HText>
                </View>
              ))}
            </View>
          ) : null}

          {/* Logo : facultatif, à l'étape « Votre agence » ; envoyé tout de suite, on peut aussi continuer sans */}
          {step?.key === 'identity' && agencyId ? (
            <View style={{ marginBottom: 18, alignItems: 'center', gap: 8 }}>
              <LogoField agencyId={agencyId} logoPath={details?.logoUrl ?? null} canEdit initial={form.nom.charAt(0).toUpperCase() || '?'} compact />
              <HText size={12} color={MUTED} style={{ textAlign: 'center' }}>{t('agencySetup.logoHint')}</HText>
            </View>
          ) : null}

          {step ? (
            <View style={{ gap: 14 }}>
              {step.fields.map((field) => (
                <AuthInput
                  key={field}
                  fieldKey={field}
                  label={t(`agencySetup.fields.${field}`)}
                  placeholder={t(`agencySetup.fields.${field}Placeholder`)}
                  value={form[field]}
                  onChangeText={(text) => change(field, text)}
                  icon={FIELD_ICONS[field]}
                  invalid={!!errors[field]}
                  fieldError={errors[field] ? t(`agencySetup.errors.${errors[field]}`) : undefined}
                  keyboardType={KEYBOARDS[field]}
                  autoCapitalize={field === 'email' ? 'none' : 'words'}
                  returnKeyType="done"
                  testID={`setup-${field}`}
                />
              ))}
            </View>
          ) : null}

          <AuthNotice message={saveError ? t('agencySetup.saveError') : null} />

          <View style={{ marginTop: 14 }}>
            {stage === 'intro' ? primary(t('agencySetup.start'), () => setStage(0)) : null}
            {step && typeof stage === 'number' ? primary(stage === total - 1 ? t('agencySetup.finish') : t('agencySetup.next'), () => void next(), busy) : null}
            {stage === 'done' ? primary(t('agencySetup.goOn'), () => router.replace('/accueil')) : null}
          </View>

          {typeof stage === 'number' && stage > 0 ? (
            <AuthLink onPress={() => { setErrors({}); setStage(stage - 1); }} link={t('agencySetup.back')} />
          ) : stage === 'intro' ? (
            <AuthLink onPress={() => void signOut().then(() => router.replace('/login'))} link={t('agencySetup.signOut')} />
          ) : null}
        </>
      )}
    </StaticAuthShell>
  );
}
