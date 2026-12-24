import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, TextInput, View } from 'react-native';

import { Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

import { cancelDepartureErrorKey, isMotifValid, useCancelDeparture } from './cancel-departure';

/** Motif obligatoire (3 lettres au moins), puis confirmation : rien n'est supprimé, tout est noté dans l'historique. */
export function CancelDepartureModal({ rentalId, visible, onClose }: { rentalId: string; visible: boolean; onClose: () => void }) {
  const { t } = useLanguage();
  const cancel = useCancelDeparture(rentalId);
  const [motif, setMotif] = useState('');
  const [error, setError] = useState<string | null>(null);
  const valid = isMotifValid(motif);

  async function submit() {
    if (!valid) return;
    setError(null);
    try {
      await cancel.mutateAsync(motif);
      setMotif('');
      onClose();
    } catch (cause) {
      setError(t(cancelDepartureErrorKey(cause)));
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 }}>
        <View style={{ backgroundColor: '#FFFFFF', borderRadius: 22, padding: 18, gap: 10 }}>
          <HText weight="bold" size={17} font="display">{t('locations.fiche.cancelDeparture.title')}</HText>
          <HText size={13} color={Palette.textSecondary}>{t('locations.fiche.cancelDeparture.body')}</HText>
          <TextInput value={motif} placeholderTextColor={Palette.textSecondary} onChangeText={setMotif} multiline placeholder={t('locations.fiche.cancelDeparture.motifPlaceholder')} accessibilityLabel={t('locations.fiche.cancelDeparture.motif')}
            style={{ minHeight: 80, borderRadius: 14, borderWidth: 1, borderColor: '#E2E4E5', padding: 12, textAlignVertical: 'top', fontSize: 14, color: Palette.textPrimary }} />
          {error ? <HText size={13} color={Palette.error}>{error}</HText> : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable onPress={onClose} accessibilityRole="button" style={{ flex: 1, height: 46, borderRadius: 14, borderWidth: 1, borderColor: '#E2E4E5', alignItems: 'center', justifyContent: 'center' }}>
              <HText weight="bold" size={14}>{t('locations.fiche.cancelDeparture.back')}</HText>
            </Pressable>
            <Pressable onPress={() => void submit()} disabled={!valid || cancel.isPending} accessibilityRole="button" style={{ flex: 1, height: 46, borderRadius: 14, backgroundColor: '#A3213D', alignItems: 'center', justifyContent: 'center', opacity: !valid || cancel.isPending ? 0.5 : 1 }}>
              {cancel.isPending ? <ActivityIndicator color="#FFFFFF" /> : <HText weight="bold" size={14} color="#FFFFFF">{t('locations.fiche.cancelDeparture.confirm')}</HText>}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
