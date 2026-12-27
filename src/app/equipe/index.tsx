import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Ionicons } from '@expo/vector-icons';

import { usePullRefresh } from '@/hooks/use-pull-refresh';
import { Avatar } from '@/components/avatar';
import { ThemedView } from '@/components/themed-view';
import { useBranches } from '@/features/branches/hooks';
import {
  useAgencyInvites,
  useAgencyMembers,
  useMyAgency,
  useRemoveMember,
  useResendAgencyInvite,
  useRevokeAgencyInvite,
  useUpdateMemberRole,
} from '@/features/agency/hooks';
import { useSession } from '@/features/auth/session-context';
import { inviteErrorKey } from '@/features/agency/invite-errors';
import { inviteStatus } from '@/features/agency/invite-code';
import { InviteResultCard } from '@/features/agency/invite-result-card';
import { AmountPermissionsCard } from '@/features/agency/amount-permissions-card';
import { canRemoveMember } from '@/features/agency/permissions';
import type { AgencyInvite, AgencyMember, AgencyRole, InviteResult } from '@/features/agency/types';
import { useLanguage } from '@/i18n/use-language';
import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { BlackButton, PageHeader, Section } from '@/features/profile/profile-ui';
import { getInitials } from '@/lib/initials';

export default function EquipeScreen() {
  const { t } = useLanguage();
  const { session } = useSession();
  const agencyQuery = useMyAgency();
  const membersQuery = useAgencyMembers(agencyQuery.data?.agencyId);
  const invitesQuery = useAgencyInvites(agencyQuery.data?.agencyId);
  const pull = usePullRefresh(() => Promise.all([membersQuery.refetch(), invitesQuery.refetch()]));
  const branchesQuery = useBranches(agencyQuery.data?.agencyId);
  const updateRole = useUpdateMemberRole(agencyQuery.data?.agencyId);
  const removeMember = useRemoveMember(agencyQuery.data?.agencyId);
  const resendInvite = useResendAgencyInvite(agencyQuery.data?.agencyId);
  const revokeInvite = useRevokeAgencyInvite(agencyQuery.data?.agencyId);

  const [lastInvite, setLastInvite] = useState<InviteResult | null>(null);

  const canManage = agencyQuery.data?.role === 'owner' || agencyQuery.data?.role === 'manager';
  const isOwner = agencyQuery.data?.role === 'owner';
  const branches = branchesQuery.data ?? [];

  function inviteName(invite: AgencyInvite) {
    return `${invite.prenom ?? ''} ${invite.nom ?? ''}`.trim() || invite.email;
  }

  function handleResend(invite: AgencyInvite) {
    resendInvite.mutate(invite.id, {
      onSuccess: (result) => setLastInvite(result),
      onError: (err) => Alert.alert(t('common.appName'), t(inviteErrorKey(err))),
    });
  }

  function handleRevoke(invite: AgencyInvite) {
    Alert.alert(t('equipe.invite.revokeConfirmTitle', { name: inviteName(invite) }), t('equipe.invite.revokeConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('equipe.invite.revoke'),
        style: 'destructive',
        onPress: () => {
          revokeInvite.mutate(invite.id, {
            onError: (err) => Alert.alert(t('common.appName'), t(inviteErrorKey(err))),
          });
        },
      },
    ]);
  }

  function handleManageMember(member: AgencyMember, canChangeRole: boolean, canRemove: boolean) {
    const otherRole: AgencyRole = member.role === 'manager' ? 'employee' : 'manager';
    const name = member.nomComplet ?? t('equipe.unnamedMember');

    const actions: Parameters<typeof Alert.alert>[2] = [{ text: t('common.cancel'), style: 'cancel' }];
    if (canChangeRole) {
      actions.push({
        text: `${t('equipe.changeRole')} → ${t(`equipe.roles.${otherRole}`)}`,
        onPress: () => {
          updateRole.mutate(
            { memberId: member.id, role: otherRole },
            { onError: () => Alert.alert(t('common.appName'), t('equipe.roleUpdateError')) }
          );
        },
      });
    }
    if (canRemove) {
      actions.push({
        text: t('equipe.removeMember'),
        style: 'destructive',
        onPress: () => confirmRemove(member, name),
      });
    }

    Alert.alert(t('equipe.manageMember'), name, actions);
  }

  function confirmRemove(member: AgencyMember, name: string) {
    Alert.alert(t('equipe.removeConfirmTitle', { name }), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('equipe.removeMember'),
        style: 'destructive',
        onPress: () => {
          removeMember.mutate(member.id, {
            onError: (err) => {
              const message =
                err instanceof Error && err.message.includes('last_owner_cannot_be_removed')
                  ? t('equipe.lastOwnerError')
                  : t('equipe.removeError');
              Alert.alert(t('common.appName'), message);
            },
          });
        },
      },
    ]);
  }

  const members = membersQuery.data ?? [];
  const invites = invitesQuery.data ?? [];
  const pending = invites.filter((i) => ['pending', 'expired'].includes(inviteStatus(i))).length;
  const INK = '#212528';
  const round = { width: 38, height: 38, borderRadius: 19, backgroundColor: '#F0F0EE', alignItems: 'center' as const, justifyContent: 'center' as const };
  const chip = (icon: keyof typeof Ionicons.glyphMap, label: string, onPress: () => void) => (
    <Pressable key={label} onPress={onPress} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, borderRadius: 20, paddingHorizontal: 14, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border }}>
      <Ionicons name={icon} size={16} color={Brand.graphite} />
      <HText weight="bold" size={13} color={Brand.graphite}>{label}</HText>
    </Pressable>
  );

  return (
    <ThemedView className="flex-1" style={{ backgroundColor: '#F2F2F0' }}>
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <PageHeader title={t('equipe.title')} />

        <ScrollView
          contentContainerStyle={{ gap: 22, paddingBottom: 48 }}
          refreshControl={
            <RefreshControl
              refreshing={pull.refreshing}
              onRefresh={pull.onRefresh}
              tintColor={Palette.primary}
            />
          }
        >
          <View style={{ marginHorizontal: 20, borderRadius: 22, backgroundColor: INK, flexDirection: 'row', overflow: 'hidden' }}>
            <View style={{ flex: 1, minHeight: 84, padding: 14, gap: 4 }}>
              <HText font="display" weight="bold" size={26} color={Brand.white}>{members.length}</HText>
              <HText size={12} color="rgba(255,255,255,0.7)">{t('equipe.kpi.members')}</HText>
            </View>
            {canManage ? (
              <View style={{ flex: 1, minHeight: 84, padding: 14, gap: 4 }}>
                <HText font="display" weight="bold" size={26} color="#EC7A45">{pending}</HText>
                <HText size={12} color="rgba(255,255,255,0.7)">{t('equipe.kpi.invites')}</HText>
              </View>
            ) : null}
          </View>

          {canManage ? (
            <View style={{ paddingHorizontal: 20, gap: 12 }}>
              <BlackButton label={t('equipe.invite.cta')} icon="person-add" onPress={() => router.push('/equipe/inviter')} />
              <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                {chip('git-branch-outline', t('equipe.branches'), () => router.push('/filiales'))}
                {chip('business-outline', t('equipe.myCompany'), () => router.push('/entreprise'))}
              </View>
              {lastInvite ? <InviteResultCard result={lastInvite} onDone={() => setLastInvite(null)} /> : null}
            </View>
          ) : (
            <View style={{ paddingHorizontal: 20, flexDirection: 'row' }}>{chip('business-outline', t('equipe.myCompany'), () => router.push('/entreprise'))}</View>
          )}

          {isOwner && agencyQuery.data?.agencyId ? <AmountPermissionsCard agencyId={agencyQuery.data.agencyId} /> : null}

          <Section title={t('equipe.membersSection')}>
            <View style={{ borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, overflow: 'hidden' }}>
              {members.map((member, i) => {
                const isSelf = member.userId === session?.user.id;
                const canChangeRole = isOwner && !isSelf && member.role !== 'owner';
                const canRemove = canRemoveMember(agencyQuery.data?.role ?? 'employee', member.role, isSelf);
                const canAct = canChangeRole || canRemove;
                const name = member.nomComplet ?? t('equipe.unnamedMember');
                return (
                  <Pressable
                    key={member.id}
                    onPress={canAct ? () => handleManageMember(member, canChangeRole, canRemove) : undefined}
                    disabled={!canAct}
                    accessibilityRole="button"
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: i === members.length - 1 ? 0 : 1, borderBottomColor: '#EEEEEC' }}
                  >
                    <Avatar path={null} size={44} initials={getInitials(name)} />
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <HText weight="bold" size={15} color={Brand.graphite} numberOfLines={1}>{isSelf ? `${name} · ${t('equipe.you')}` : name}</HText>
                      {member.branchNom ? <HText size={12} color={Palette.textSecondary} numberOfLines={1}>{member.branchNom}</HText> : null}
                    </View>
                    <View style={{ borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: member.role === 'owner' ? '#FFF3EB' : '#F0F0EE' }}>
                      <HText weight="bold" size={11} color={member.role === 'owner' ? '#A8431A' : Brand.graphite}>{t(`equipe.roles.${member.role}`)}</HText>
                    </View>
                    {canAct ? <Ionicons name="ellipsis-horizontal" size={18} color={Palette.textSecondary} /> : null}
                  </Pressable>
                );
              })}
            </View>
          </Section>

          {canManage && invites.length > 0 ? (
            <Section title={t('equipe.pendingInvites')}>
              <View style={{ borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, overflow: 'hidden' }}>
                {invites.map((invite, i) => {
                  const status = inviteStatus(invite);
                  const branchLabel = invite.branchId ? (branches.find((b) => b.id === invite.branchId)?.nom ?? null) : null;
                  const open = status === 'pending' || status === 'expired';
                  return (
                    <View key={invite.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderBottomWidth: i === invites.length - 1 ? 0 : 1, borderBottomColor: '#EEEEEC' }}>
                      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                        <HText weight="bold" size={15} color={Brand.graphite} numberOfLines={1}>{inviteName(invite)}</HText>
                        <HText size={12} color={Palette.textSecondary} numberOfLines={1}>{`${t(`equipe.roles.${invite.role}`)}${branchLabel ? ` · ${branchLabel}` : ''}`}</HText>
                        <View style={{ alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: status === 'expired' ? '#FFF3EB' : '#F0F0EE' }}>
                          <HText weight="bold" size={10} color={status === 'expired' ? '#A8431A' : Brand.graphite}>{t(`equipe.invite.status.${status}`)}</HText>
                        </View>
                      </View>
                      {open ? (
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <Pressable onPress={() => handleResend(invite)} disabled={resendInvite.isPending} accessibilityRole="button" accessibilityLabel={t('equipe.invite.resend')} style={round}>
                            <Ionicons name="refresh" size={17} color={Brand.graphite} />
                          </Pressable>
                          <Pressable onPress={() => handleRevoke(invite)} disabled={revokeInvite.isPending} accessibilityRole="button" accessibilityLabel={t('equipe.invite.revoke')} style={round}>
                            <Ionicons name="close" size={18} color={Palette.textSecondary} />
                          </Pressable>
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </Section>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}
