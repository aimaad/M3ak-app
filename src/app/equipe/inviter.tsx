import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Ionicons } from '@expo/vector-icons';

import { ThemedView } from '@/components/themed-view';
import { Palette, Brand } from '@/constants/theme';
import { Field } from '@/features/customers/form/form-ui';
import { HText } from '@/features/dashboard/home-ui';
import { BlackButton, Card, PageHeader } from '@/features/profile/profile-ui';
import { useCreateAgencyInvite, useMyAgency, useMyProfile } from '@/features/agency/hooks';
import { inviteErrorKey } from '@/features/agency/invite-errors';
import { InviteResultCard } from '@/features/agency/invite-result-card';
import { isInviteFormValid, validateInviteForm, type InviteFormValues } from '@/features/agency/invite-validation';
import { INVITABLE_ROLES, type AgencyRole, type InviteResult } from '@/features/agency/types';
import { useBranches } from '@/features/branches/hooks';
import { useLanguage } from '@/i18n/use-language';
import { safeBack } from '@/lib/navigation';

const EMPTY_VALUES: InviteFormValues = { prenom: '', nom: '', email: '', role: 'employee' };

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected }} style={{ minHeight: 44, borderRadius: 22, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: selected ? '#212528' : '#F0F0EE' }}>
      <HText weight="bold" size={13} color={selected ? Brand.white : Brand.graphite}>{label}</HText>
    </Pressable>
  );
}

export default function InviterScreen() {
  const { t } = useLanguage();
  const agencyQuery = useMyAgency();
  const agencyId = agencyQuery.data?.agencyId;
  const profileQuery = useMyProfile(agencyId);
  const branchesQuery = useBranches(agencyId);
  const createInvite = useCreateAgencyInvite();

  const [values, setValues] = useState<InviteFormValues>(EMPTY_VALUES);
  const [branchId, setBranchId] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<InviteResult | null>(null);

  const isOwner = agencyQuery.data?.role === 'owner';
  const canInvite = isOwner || agencyQuery.data?.role === 'manager';
  const profileReady = !!profileQuery.data;
  // Membre rattaché à une filiale (hors admin) : il invite uniquement dans SA filiale.
  const myBranchId = isOwner ? null : (profileQuery.data?.branchId ?? null);
  const branches = branchesQuery.data ?? [];
  const myBranchName = myBranchId ? (branches.find((b) => b.id === myBranchId)?.nom ?? null) : null;

  const errors = validateInviteForm(values);

  function update<K extends keyof InviteFormValues>(key: K, value: InviteFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit() {
    setTouched(true);
    setSubmitError(null);
    if (!agencyId || !profileReady || !isInviteFormValid(errors)) return;

    try {
      const created = await createInvite.mutateAsync({
        agencyId,
        email: values.email.trim().toLowerCase(),
        prenom: values.prenom.trim(),
        nom: values.nom.trim(),
        role: values.role,
        branchId: myBranchId ?? branchId,
      });
      setResult(created);
    } catch (error) {
      setSubmitError(t(inviteErrorKey(error)));
    }
  }

  function fieldError(field: 'prenom' | 'nom' | 'email') {
    const code = errors[field];
    return touched && code ? t(`auth.errors.${code}`) : undefined;
  }

  if (agencyQuery.data && !canInvite) {
    return (
      <ThemedView className="flex-1" style={{ backgroundColor: '#F2F2F0' }}>
        <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
          <PageHeader title={t('equipe.invite.title')} />
          <HText size={14} color={Palette.textSecondary} style={{ paddingHorizontal: 24 }}>{t('equipe.invite.notAllowed')}</HText>
        </SafeAreaView>
      </ThemedView>
    );
  }

  return (
    <ThemedView className="flex-1" style={{ backgroundColor: '#F2F2F0' }}>
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <PageHeader title={t('equipe.invite.title')} />
        <ScrollView contentContainerStyle={{ gap: 16, paddingHorizontal: 20, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
          {result ? (
            <InviteResultCard result={result} onDone={() => safeBack()} />
          ) : (
            <>
              <Card>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <Field flex required label={t('auth.prenom')} value={values.prenom} onChangeText={(v) => update('prenom', v)} error={fieldError('prenom')} />
                  <Field flex required label={t('auth.nom')} value={values.nom} onChangeText={(v) => update('nom', v)} error={fieldError('nom')} />
                </View>
                <Field required label={t('auth.email')} value={values.email} onChangeText={(v) => update('email', v)} autoCapitalize="none" keyboardType="email-address" placeholder="nom@exemple.com" error={fieldError('email')} />
              </Card>

              <Card gap={10}>
                <HText weight="bold" size={12} color={Brand.graphite}>{t('equipe.invite.role')}</HText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {INVITABLE_ROLES.map((role: AgencyRole) => (
                    <Chip key={role} label={t(`equipe.roles.${role}`)} selected={values.role === role} onPress={() => update('role', role)} />
                  ))}
                </View>

                {profileReady ? (
                  myBranchId ? (
                    <View style={{ gap: 6 }}>
                      <HText weight="bold" size={12} color={Brand.graphite}>{t('equipe.invite.branch')}</HText>
                      <Chip label={myBranchName ?? t('equipe.invite.yourBranch')} selected onPress={() => undefined} />
                    </View>
                  ) : branches.length > 0 ? (
                    <View style={{ gap: 6 }}>
                      <HText weight="bold" size={12} color={Brand.graphite}>{t('equipe.invite.branch')}</HText>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        <Chip label={t('equipe.invite.allAgency')} selected={branchId === null} onPress={() => setBranchId(null)} />
                        {branches.map((branch) => (
                          <Chip key={branch.id} label={branch.nom} selected={branchId === branch.id} onPress={() => setBranchId(branch.id)} />
                        ))}
                      </View>
                    </View>
                  ) : null
                ) : null}
              </Card>

              <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 4 }}>
                <Ionicons name="information-circle-outline" size={16} color={Palette.textSecondary} style={{ marginTop: 1 }} />
                <HText size={12} color={Palette.textSecondary} style={{ flex: 1 }}>{t('equipe.invite.emailBinding')}</HText>
              </View>

              {submitError ? <HText size={13} color="#A8431A">{submitError}</HText> : null}

              <BlackButton
                label={createInvite.isPending ? t('equipe.invite.sending') : t('equipe.invite.send')}
                icon="send"
                onPress={handleSubmit}
                disabled={!profileReady}
                loading={createInvite.isPending}
              />
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}
