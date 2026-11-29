// Preuve d'une ligne de dommage : photo AVANT (départ) et photo APRÈS (retour), grandes, avec l'heure du serveur. Chargée en parallèle et gardée en cache
// (rouvrir la même preuve est instantané). Les photos s'affichent dès qu'elles arrivent, chacune dans sa carte.
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Brand, Palette } from '@/constants/theme';
import { useLanguage } from '@/i18n/use-language';

import { loadProof, type BeforeAfter } from './api';

type Shot = BeforeAfter['before'];

const formatAt = (iso: string) => new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

function ProofCard({ label, color, icon, shot, loading, none }: { label: string; color: string; icon: 'time-outline' | 'camera-outline'; shot: Shot; loading: boolean; none: string }) {
  return (
    <View style={{ borderRadius: 28, overflow: 'hidden', backgroundColor: Brand.graphite, aspectRatio: 4 / 3 }} accessible accessibilityLabel={label}>
      {shot ? <Image source={{ uri: shot.url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          {loading ? <ActivityIndicator color="#fff" /> : <Ionicons name="image-outline" size={34} color="rgba(255,255,255,0.55)" />}
          {!loading ? <ThemedText type="small" style={{ color: 'rgba(255,255,255,0.7)' }}>{none}</ThemedText> : null}
        </View>
      )}
      <View style={{ position: 'absolute', top: 12, left: 12, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: color, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
        <Ionicons name={icon} size={14} color="#fff" />
        <ThemedText type="smallBold" style={{ color: '#fff' }}>{label}</ThemedText>
      </View>
      {shot ? (
        <View style={{ position: 'absolute', bottom: 12, right: 12, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
          <ThemedText type="small" style={{ color: '#fff', fontSize: 11 }}>{formatAt(shot.at)}</ThemedText>
        </View>
      ) : null}
    </View>
  );
}

export function ProofSheet({ title, findingId, departInspectionId, onClose }: { title: string; findingId: string; departInspectionId: string | null; onClose: () => void }) {
  const { t } = useLanguage();
  // Les liens signés durent 10 min : le cache garde la preuve 8 min au plus.
  const query = useQuery({ queryKey: ['settlement-proof', findingId, departInspectionId], queryFn: () => loadProof(findingId, departInspectionId), staleTime: 8 * 60 * 1000 });
  const data = query.data ?? null;
  const loading = query.isPending;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.6)' }}>
        <View style={{ maxHeight: '92%', backgroundColor: Palette.background, borderTopLeftRadius: 32, borderTopRightRadius: 32, paddingTop: 10 }}>
          <View style={{ alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: Palette.border, marginBottom: 10 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingBottom: 12 }}>
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: Palette.warningSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="shield-checkmark-outline" size={22} color={Brand.orange} />
            </View>
            <View style={{ flex: 1 }}>
              <ThemedText type="subtitle" numberOfLines={2}>{title}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">{t('retour.retenue.proof')}</ThemedText>
            </View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common.close')} hitSlop={10} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: Palette.card, borderWidth: 1, borderColor: Palette.border, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="close" size={20} color={Palette.textPrimary} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ gap: 14, paddingHorizontal: 20, paddingBottom: 28 }}>
            <ProofCard label={t('retour.retenue.proofBefore')} color={Palette.success} icon="time-outline" shot={data?.before ?? null} loading={loading} none={t('retour.retenue.proofNone')} />
            <ProofCard label={t('retour.retenue.proofAfter')} color={Brand.orange} icon="camera-outline" shot={data?.after ?? null} loading={loading} none={t('retour.retenue.proofNone')} />
            {query.isError ? <ThemedText type="small" style={{ color: Palette.error }}>{t('retour.retenue.proofNone')}</ThemedText> : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
