import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Ionicons } from '@expo/vector-icons';
import { Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { Field } from '@/features/customers/form/form-ui';
import { ActionRow, BlackButton, Card, PageHeader, ProfileHero, Section } from '@/features/profile/profile-ui';
import { useMyAgency, useMyProfile, useUpdateMyProfile, useUploadMemberAvatar } from '@/features/agency/hooks';
import type { MemberProfile } from '@/features/agency/types';
import { signOut, updateMyPassword } from '@/features/auth/api';
import { isPasswordChangeFormValid, validatePasswordChangeForm } from '@/features/auth/validation';
import { unregisterThisDevice } from '@/features/notifications/push';
import { NotificationSettings } from '@/features/notifications/notification-settings';
import { useRemoveMySignature, useSignature } from '@/features/signatures/hooks';
import { SignatureView } from '@/features/signatures/signature-pad';
import { getInitials } from '@/lib/initials';
import { useLanguage } from '@/i18n/use-language';

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
}

async function pickImage(source: 'library' | 'camera'): Promise<string | null> {
  const permission =
    source === 'library'
      ? await ImagePicker.requestMediaLibraryPermissionsAsync()
      : await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) return null;

  const result =
    source === 'library'
      ? await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 })
      : await ImagePicker.launchCameraAsync({ quality: 0.7 });
  return result.canceled ? null : (result.assets[0]?.uri ?? null);
}

export default function ProfilScreen() {
  const { t } = useLanguage();
  const agencyQuery = useMyAgency();
  const profileQuery = useMyProfile(agencyQuery.data?.agencyId);

  return (
    <ThemedView className="flex-1" style={{ backgroundColor: '#F2F2F0' }}>
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <PageHeader title={t('profil.title')} />

        {profileQuery.isLoading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color={Palette.primary} />
          </View>
        ) : !profileQuery.data ? (
          <View className="flex-1 items-center justify-center px-8">
            <ThemedText type="default" themeColor="textSecondary">
              {t('profil.loadError')}
            </ThemedText>
          </View>
        ) : (
          <ProfilForm agencyId={agencyQuery.data?.agencyId} profile={profileQuery.data} />
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

function ProfilForm({ agencyId, profile }: { agencyId: string | undefined; profile: MemberProfile }) {
  const { t } = useLanguage();
  const updateProfile = useUpdateMyProfile(agencyId);
  const uploadAvatar = useUploadMemberAvatar(agencyId);
  const signatureQuery = useSignature(profile.signaturePath);
  const removeSignature = useRemoveMySignature(agencyId);

  const [prenom, setPrenom] = useState(profile.prenom ?? '');
  const [nom, setNom] = useState(profile.nom ?? '');
  const [profileTouched, setProfileTouched] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState(false);

  const [passwordOpen, setPasswordOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState(false);

  const passwordErrors = validatePasswordChangeForm({ password, confirmPassword });

  async function handlePickAvatar(source: 'library' | 'camera') {
    const uri = await pickImage(source);
    if (!uri) return;
    try {
      await uploadAvatar.mutateAsync({ memberId: profile.id, localUri: uri });
    } catch {
      Alert.alert(t('common.appName'), t('profil.avatarError'));
    }
  }

  async function handleSaveProfile() {
    setProfileTouched(true);
    setProfileError(null);
    setProfileSuccess(false);
    if (!prenom.trim() || !nom.trim()) return;

    try {
      await updateProfile.mutateAsync({ memberId: profile.id, input: { prenom, nom } });
      setProfileSuccess(true);
    } catch {
      setProfileError(t('profil.updateError'));
    }
  }

  async function handleChangePassword() {
    setPasswordError(null);
    setPasswordSuccess(false);
    if (!isPasswordChangeFormValid(passwordErrors)) return;

    setIsChangingPassword(true);
    try {
      await updateMyPassword(password);
      setPassword('');
      setConfirmPassword('');
      setPasswordSuccess(true);
    } catch {
      setPasswordError(t('profil.passwordError'));
    } finally {
      setIsChangingPassword(false);
    }
  }

  const dirty = prenom.trim() !== (profile.prenom ?? '').trim() || nom.trim() !== (profile.nom ?? '').trim();

  function choosePhoto() {
    Alert.alert(t('profil.changePhoto'), undefined, [
      { text: t('common.camera'), onPress: () => void handlePickAvatar('camera') },
      { text: t('common.gallery'), onPress: () => void handlePickAvatar('library') },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  }

  function confirmSignOut() {
    Alert.alert(t('accueil.home.menu.signOutTitle'), t('accueil.home.menu.signOutBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('auth.signOut'), onPress: async () => { await unregisterThisDevice(); await signOut(); } },
    ]);
  }

  return (
    <ScrollView contentContainerStyle={{ gap: 22, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <ProfileHero
        photoPath={profile.photoPath} initials={getInitials(profile.nomComplet ?? '')} name={profile.nomComplet ?? ''}
        role={t(`equipe.roles.${profile.role}`)} branch={profile.branchNom} since={formatDate(profile.createdAt)}
        busy={uploadAvatar.isPending} onChangePhoto={choosePhoto}
      />

      <Section title={t('profil.sections.info')}>
        <Card>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Field flex label={t('profil.fields.prenom')} required value={prenom} onChangeText={(v) => { setPrenom(v); setProfileSuccess(false); }} error={profileTouched && !prenom.trim() ? t('profil.errors.required') : undefined} />
            <Field flex label={t('profil.fields.nom')} required value={nom} onChangeText={(v) => { setNom(v); setProfileSuccess(false); }} error={profileTouched && !nom.trim() ? t('profil.errors.required') : undefined} />
          </View>
          {profileError ? <HText size={12} color="#A8431A">{profileError}</HText> : null}
          {profileSuccess && !dirty ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="checkmark-circle" size={16} color="#212528" />
              <HText weight="bold" size={13} color="#212528">{t('profil.updateSuccess')}</HText>
            </View>
          ) : null}
          {dirty ? <BlackButton label={updateProfile.isPending ? t('profil.saving') : t('profil.save')} onPress={handleSaveProfile} loading={updateProfile.isPending} /> : null}
        </Card>
      </Section>

      <Section title={t('profil.signature.section')}>
        <Card>
          {profile.signaturePath && signatureQuery.data ? (
            <View style={{ alignItems: 'center', borderRadius: 16, backgroundColor: '#F4F4F2', padding: 12 }}><SignatureView signature={signatureQuery.data} /></View>
          ) : profile.signaturePath && signatureQuery.isLoading ? (
            <ActivityIndicator color={Palette.primary} />
          ) : (
            <View style={{ minHeight: 70, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#C9C9C6', alignItems: 'center', justifyContent: 'center', padding: 12 }}>
              <HText size={13} color={Palette.textSecondary} style={{ textAlign: 'center' }}>{t('profil.signature.none')}</HText>
            </View>
          )}
          <ActionRow icon="create-outline" label={profile.signaturePath ? t('profil.signature.change') : t('profil.signature.add')} onPress={() => router.push('/profil/signature')} />
          {profile.signaturePath ? (
            <Pressable onPress={() => removeSignature.mutate(profile.id, { onError: () => Alert.alert(t('common.appName'), t('profil.signature.saveError')) })} disabled={removeSignature.isPending} accessibilityRole="button" style={{ alignSelf: 'flex-start', minHeight: 40, justifyContent: 'center' }}>
              <HText weight="bold" size={13} color={Palette.textSecondary}>{t('profil.signature.remove')}</HText>
            </Pressable>
          ) : null}
        </Card>
      </Section>

      <Section title={t('profil.sections.password')}>
        <Card>
          <ActionRow icon="lock-closed-outline" label={t('profil.changePassword')} onPress={() => setPasswordOpen((o) => !o)} open={passwordOpen} />
          {passwordOpen ? (
            <View style={{ gap: 12 }}>
              <Field secure autoCapitalize="none" label={t('profil.fields.newPassword')} value={password} onChangeText={(v) => { setPassword(v); setPasswordSuccess(false); }} />
              <Field secure autoCapitalize="none" label={t('profil.fields.confirmPassword')} value={confirmPassword} onChangeText={setConfirmPassword} />
              {passwordError ? <HText size={12} color="#A8431A">{passwordError}</HText> : null}
              {passwordSuccess ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name="checkmark-circle" size={16} color="#212528" />
                  <HText weight="bold" size={13} color="#212528">{t('profil.passwordSuccess')}</HText>
                </View>
              ) : null}
              <BlackButton label={isChangingPassword ? t('profil.saving') : t('profil.changePassword')} onPress={handleChangePassword} disabled={!password} loading={isChangingPassword} />
            </View>
          ) : null}
        </Card>
      </Section>

      <NotificationSettings agencyId={agencyId} />

      <Pressable onPress={confirmSignOut} accessibilityRole="button" style={{ marginHorizontal: 20, minHeight: 54, borderRadius: 27, backgroundColor: '#F0F0EE', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        <Ionicons name="log-out-outline" size={19} color={Palette.textSecondary} />
        <HText weight="bold" size={15} color="#212528">{t('auth.signOut')}</HText>
      </Pressable>
    </ScrollView>
  );
}
