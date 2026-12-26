import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Alert, Pressable, ScrollView, View } from 'react-native';

import { ThemedView } from '@/components/themed-view';
import { Brand, Palette } from '@/constants/theme';
import { useMyAgency, useMyProfile } from '@/features/agency/hooks';
import { useBranches, useDeleteBranch } from '@/features/branches/hooks';
import { EmptyDashed } from '@/features/customers/list/list-ui';
import { HText } from '@/features/dashboard/home-ui';
import { BlackButton, PageHeader } from '@/features/profile/profile-ui';
import { useLanguage } from '@/i18n/use-language';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function FilialesScreen() {
  const { t } = useLanguage();
  const agencyQuery = useMyAgency();
  const branchesQuery = useBranches(agencyQuery.data?.agencyId);
  const deleteBranch = useDeleteBranch(agencyQuery.data?.agencyId);

  const profileQuery = useMyProfile(agencyQuery.data?.agencyId);
  const role = agencyQuery.data?.role;
  // Un responsable rattaché à une filiale ne gère pas les filiales (il ne voit que la sienne).
  const isManager =
    role === 'owner' || (role === 'manager' && !!profileQuery.data && profileQuery.data.branchId === null);
  const branches = branchesQuery.data ?? [];

  function handleDelete(id: string, nom: string) {
    Alert.alert(t('filiales.deleteConfirmTitle', { nom }), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('filiales.delete'),
        onPress: () => {
          deleteBranch.mutate(id, {
            onError: () => Alert.alert(t('common.appName'), t('filiales.deleteError')),
          });
        },
      },
    ]);
  }

  return (
    <ThemedView className="flex-1" style={{ backgroundColor: '#F2F2F0' }}>
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right']}>
        <PageHeader title={t('filiales.title')} />

        <ScrollView contentContainerStyle={{ gap: 18, paddingBottom: 48 }}>
          <View style={{ marginHorizontal: 20, borderRadius: 22, backgroundColor: '#212528', padding: 16, gap: 4 }}>
            <HText font="display" weight="bold" size={28} color={Brand.white}>{branches.length}</HText>
            <HText size={12} color="rgba(255,255,255,0.7)">{t('filiales.title')}</HText>
          </View>

          {isManager ? (
            <View style={{ paddingHorizontal: 20 }}>
              <BlackButton label={t('filiales.addAction')} icon="add" onPress={() => router.push('/filiales/nouveau')} />
            </View>
          ) : null}

          {branches.length === 0 ? (
            <EmptyDashed icon="git-branch-outline" text={t('filiales.empty')} />
          ) : (
            <View style={{ marginHorizontal: 20, borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, overflow: 'hidden' }}>
              {branches.map((branch, i) => (
                <Pressable
                  key={branch.id}
                  onPress={isManager ? () => handleDelete(branch.id, branch.nom) : undefined}
                  disabled={!isManager}
                  accessibilityRole="button"
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: i === branches.length - 1 ? 0 : 1, borderBottomColor: '#EEEEEC' }}
                >
                  <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#F0F0EE', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="git-branch-outline" size={20} color={Brand.graphite} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <HText weight="bold" size={15} color={Brand.graphite} numberOfLines={1}>{branch.nom}</HText>
                    {branch.ville ? <HText size={12} color={Palette.textSecondary} numberOfLines={1}>{branch.ville}</HText> : null}
                  </View>
                  {isManager ? <Ionicons name="trash-outline" size={19} color={Palette.textSecondary} /> : null}
                </Pressable>
              ))}
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}
