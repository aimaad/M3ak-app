// Éléments communs « passer l'inspection » (départ et retour) : la feuille avec la raison obligatoire, et le minimum demandé quand on passe.
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, TextInput, View } from 'react-native';

import { Button, FormField, Segmented } from '@/components/form';
import { NextChevron } from '@/components/next-chevron';
import { ThemedText } from '@/components/themed-text';
import { Brand, Palette } from '@/constants/theme';
import { useLanguage } from '@/i18n/use-language';

import { saveSkipReadings, type DepartInspection } from './api';
import { SKIP_REASONS, skipReasonValid, type SkipReason } from './flow';

export function SkipSheet({ visible, onClose, onConfirm, pending }: { visible: boolean; onClose: () => void; onConfirm: (reason: SkipReason, text: string) => void; pending: boolean }) {
  const { t } = useLanguage();
  const [reason, setReason] = useState<SkipReason | null>(null);
  const [text, setText] = useState('');
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 justify-end bg-black/40">
        <View className="gap-3 rounded-t-3xl bg-background p-5 pb-8">
          <ThemedText type="subtitle">{t('departure.etat.skipTitle')}</ThemedText>
          <View className="rounded-2xl p-3" style={{ backgroundColor: Palette.warningSoft }}><ThemedText type="small" style={{ color: Palette.warning }}>{t('departure.etat.skipWarning')}</ThemedText></View>
          <ThemedText type="smallBold">{t('departure.etat.skipReasonLabel')}</ThemedText>
          {SKIP_REASONS.map((code) => (
            <Pressable key={code} onPress={() => setReason(code)} accessibilityRole="radio" accessibilityState={{ selected: reason === code }} className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-3" style={reason === code ? { borderColor: Brand.orange } : undefined}>
              <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: reason === code ? Brand.orange : Palette.border, backgroundColor: reason === code ? Brand.orange : 'transparent' }} />
              <ThemedText type="small">{t(`departure.etat.reasons.${code}`)}</ThemedText>
            </Pressable>
          ))}
          {reason === 'autre' ? <TextInput value={text} onChangeText={setText} placeholder={t('departure.etat.reasonText')} placeholderTextColor={Palette.textSecondary} className="rounded-xl border border-border px-3 py-3" /> : null}
          <Button label={t('departure.etat.skipConfirm')} disabled={!skipReasonValid(reason, text)} loading={pending} onPress={() => reason && onConfirm(reason, text)} />
          <Button variant="secondary" label={t('common.cancel')} onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

/** Quand l'inspection est passée : kilométrage, carburant et photo du tableau de bord restent demandés. */
export function SkippedDashboard({ inspection, agencyId, reasonLabel, onSaved, onUndo }: { inspection: DepartInspection; agencyId: string; reasonLabel: string; onSaved: () => void; onUndo?: () => void }) {
  const { t } = useLanguage();
  // null = champ non touché (on montre la valeur déjà enregistrée) ; texte, même vide = la valeur de l'employé : elle REMPLACE l'ancienne.
  const [km, setKm] = useState<string | null>(null);
  const kmText = km !== null ? km : inspection.kilometrage != null ? String(inspection.kilometrage) : '';
  const [fuel, setFuel] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showError, setShowError] = useState(false);

  async function save() {
    const value = Number(kmText);
    if (!kmText || !Number.isFinite(value) || value < 0) { setShowError(true); return; }
    setSaving(true);
    try { await saveSkipReadings(inspection.id, Math.round(value), fuel === null ? inspection.fuelEighths : Number(fuel)); onSaved(); }
    finally { setSaving(false); }
  }

  return (
    <View className="gap-3 rounded-3xl border border-border bg-card p-4">
      <ThemedText type="smallBold">{reasonLabel ? t('departure.etat.skippedSummary', { reason: reasonLabel }) : t('departure.etat.skippedNoReason')}</ThemedText>
      {inspection.skippedAt ? (
        <ThemedText type="small" themeColor="textSecondary">
          {t('departure.etat.skippedBy', { when: new Date(inspection.skippedAt).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }), who: inspection.skippedByName ?? '—' })}
        </ThemedText>
      ) : null}
      <ThemedText type="small" themeColor="textSecondary">{t('departure.etat.dashboardNote')}</ThemedText>
      <FormField label={t('departure.etat.km')} value={kmText} onChangeText={setKm} thousands unit="km" keyboardType="number-pad" error={kmText ? undefined : t('departure.etat.kmRequired')} showError={showError} />
      <Segmented label={t('departure.etat.fuel')} options={['0', '1', '2', '3', '4', '5', '6', '7', '8'].map((v) => ({ value: v, label: v }))} value={fuel ?? (inspection.fuelEighths != null ? String(inspection.fuelEighths) : null)} onChange={setFuel} />
      <Pressable onPress={() => router.push({ pathname: '/inspection/tableau', params: { inspectionId: inspection.id, agencyId } })} accessibilityRole="button" className="flex-row items-center gap-3 rounded-2xl border border-border px-3 py-3">
        <Ionicons name={inspection.hasDashboardPhoto ? 'checkmark-circle' : 'camera-outline'} size={20} color={inspection.hasDashboardPhoto ? Palette.success : Palette.textSecondary} />
        <ThemedText type="small" style={{ flex: 1, flexShrink: 1 }}>{inspection.hasDashboardPhoto ? t('departure.etat.dashboardDone') : t('departure.etat.dashboardPhoto')}</ThemedText>
        <NextChevron size={16} color={Palette.textSecondary} />
      </Pressable>
      <Button label={t('departure.etat.saveContinue')} loading={saving} onPress={save} />
      {onUndo ? (
        <Pressable onPress={onUndo} accessibilityRole="button" className="flex-row items-center justify-center gap-2 pt-1" style={{ minHeight: 36 }}>
          <Ionicons name="clipboard-outline" size={16} color={Palette.primary} />
          <ThemedText type="smallBold" style={{ color: Palette.primary, flexShrink: 1, textAlign: 'center' }}>{t('departure.etat.undoSkip')}</ThemedText>
        </Pressable>
      ) : null}
    </View>
  );
}
