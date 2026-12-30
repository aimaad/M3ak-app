import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Logo } from '@/components/logo';
import { HText } from '@/features/dashboard/home-ui';
import { saveMyNames, signOut } from '@/features/auth/api';
import { AuthButton, AuthInput, AuthLink, AuthNotice, AuthShell, AuthTitle, MUTED } from '@/features/auth/auth-shell';
import { buildFullName, readNamesFromMetadata, validatePersonName } from '@/features/auth/names';
import { useSession } from '@/features/auth/session-context';
import { useMyAgency, useRedeemInvite } from '@/features/agency/hooks';
import { formatInviteCode, INVITE_CODE_LENGTH, isValidInviteCode, normalizeInviteCode } from '@/features/agency/invite-code';
import { inviteErrorKey } from '@/features/agency/invite-errors';
import { useLanguage } from '@/i18n/use-language';
import { errorReference, friendlyErrorKey, userErrorMessage } from '@/lib/user-errors';

/**
 * Après la création du compte : saisir le code d'invitation (ou le code propriétaire) pour rejoindre son agence.
 * Même composition que la connexion. La logique est inchangée.
 */
export default function OnboardingScreen() {
  const { t, language } = useLanguage();
  const agencyQuery = useMyAgency();
  const redeemInvite = useRedeemInvite();

  const { session } = useSession();
  // Prénom/nom saisis à l'inscription ; sinon (ancien compte) on les demande ici.
  const savedNames = readNamesFromMetadata(session?.user.user_metadata);
  const [prenom, setPrenom] = useState('');
  const [nomFamille, setNomFamille] = useState('');
  const names = savedNames ?? { prenom, nom: nomFamille };
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  function namesAreValid() {
    return !validatePersonName(names.prenom) && !validatePersonName(names.nom);
  }

  async function ensureNamesSaved() {
    if (!savedNames) await saveMyNames(names);
  }

  async function handleJoin() {
    setError(null);
    if (!isValidInviteCode(code) || !namesAreValid()) {
      setError(t('onboarding.errors.required'));
      return;
    }
    try {
      await ensureNamesSaved();
      await redeemInvite.mutateAsync(normalizeInviteCode(code));
      router.replace('/accueil');
    } catch (err) {
      console.warn('Échec pour rejoindre une agence :', err);
      const general = friendlyErrorKey(err, 'errors.none');
      if (['errors.network', 'errors.rateLimit', 'errors.emailNotConfirmed', 'errors.server', 'errors.emailSend'].includes(general)) {
        setError(userErrorMessage(err, t));
      } else {
        const key = inviteErrorKey(err);
        const reference = key.endsWith('.generic') ? errorReference(err) : null;
        setError(reference ? `${t(key)} ${t('errors.reference', { reference })}` : t(key));
      }
    }
  }

  if (agencyQuery.data) {
    return <Redirect href="/accueil" />;
  }

  return (
    <AuthShell left={<Logo tone="light" size={54} wordSize={30} />}>
      <AuthTitle title={t('onboarding.title')} subtitle={t('onboarding.subtitle')} />

      {savedNames ? null : (
        <>
          <AuthInput fieldKey="prenom" label={t('auth.prenom')} value={prenom} onChangeText={setPrenom} icon="person-outline" autoCapitalize="words" autoComplete="given-name" testID="onboarding-prenom" />
          <View style={{ height: 14 }} />
          <AuthInput fieldKey="nom" label={t('auth.nom')} value={nomFamille} onChangeText={setNomFamille} icon="person-outline" autoCapitalize="words" autoComplete="family-name" testID="onboarding-nom" />
          <View style={{ height: 14 }} />
        </>
      )}

      <AuthInput
        fieldKey="code"
        label={t('onboarding.inviteCode')}
        placeholder="ABCD-EFGH-JK23"
        value={code}
        onChangeText={(value) => setCode(formatInviteCode(value))}
        icon="key-outline"
        invalid={!!error}
        autoCapitalize="characters"
        maxLength={INVITE_CODE_LENGTH + 2}
        returnKeyType="go"
        onSubmitEditing={() => void handleJoin()}
        testID="onboarding-code"
      />

      <View style={{ marginTop: 10, gap: 4 }}>
        {savedNames ? (
          <HText weight="semibold" size={13} color={MUTED}>
            {buildFullName(savedNames)}
          </HText>
        ) : null}
        <HText size={12} color={MUTED} style={{ lineHeight: 18 }}>
          {t('onboarding.joinHint', { email: session?.user.email ?? '' })}
        </HText>
      </View>

      <AuthNotice message={error} />

      <View style={{ marginTop: 14 }}>
        <AuthButton label={t('onboarding.joinAction')} onPress={() => void handleJoin()} busy={redeemInvite.isPending} rtl={language === 'ar'} />
      </View>

      <AuthLink onPress={() => void signOut()} link={t('auth.signOut')} />
      <HText size={12} color={MUTED} style={{ textAlign: 'center', lineHeight: 18 }}>
        {t('onboarding.noAgencyNote')}
      </HText>
    </AuthShell>
  );
}
