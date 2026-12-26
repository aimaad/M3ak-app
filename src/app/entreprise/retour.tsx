import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, View } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import { Field } from '@/features/customers/form/form-ui';
import { HText } from '@/features/dashboard/home-ui';
import { BlackButton, Card, Section } from '@/features/profile/profile-ui';
import { Divider, Note, RadioRows, SavedLine, SettingsPage, SwitchRow } from '@/features/profile/settings-ui';
import { useMyAgency } from '@/features/agency/hooks';
import { fetchLateMessages, fetchNoticeReviewedAt, saveLateMessages, setNoticeReviewed } from '@/features/rentals/late/api';
import { fillTemplate } from '@/features/rentals/late/model';
import { sampleNoticeParagraphs } from '@/features/rentals/late/notice';
import { useDeparturePolicy } from '@/features/rentals/hooks';
import { setEmployeesCanValidate } from '@/features/return/settings-api';
import { useReturnRules, useSaveReturnRules } from '@/features/return/settings-hooks';
import { DEFAULT_RETURN_RULES, type LateMode, type ReturnRules } from '@/features/return/settings-api';
import ar from '@/i18n/locales/ar.json';
import fr from '@/i18n/locales/fr.json';
import { useLanguage } from '@/i18n/use-language';

const MODES: LateMode[] = ['hourly', 'daily', 'extend', 'none'];

/** Réglages › Règles de retour (propriétaire) : que faire d'un retard ? Quatre modes au choix. */
export default function ReturnRulesScreen() {
  const { t } = useLanguage();
  const agency = useMyAgency();
  const agencyId = agency.data?.agencyId;
  const rulesQuery = useReturnRules(agencyId);
  const save = useSaveReturnRules(agencyId);
  const policy = useDeparturePolicy(agencyId);
  const queryClient = useQueryClient();
  const employeesCanValidate = policy.data?.employeesCanValidateRetenue ?? true;
  async function toggleEmployees(next: boolean) {
    try { await setEmployeesCanValidate(agencyId as string, next); await queryClient.invalidateQueries({ queryKey: ['departure-policy', agencyId] }); }
    catch { Alert.alert(t('common.appName'), t('retour.rules.error')); }
  }
  const reviewedQuery = useQuery({ queryKey: ['late-notice-reviewed', agencyId], queryFn: () => fetchNoticeReviewedAt(agencyId as string), enabled: !!agencyId });
  const reviewed = !!reviewedQuery.data;
  const [reviewDone, setReviewDone] = useState(false);
  async function markReviewed() {
    try { await setNoticeReviewed(agencyId as string); setReviewDone(true); await queryClient.invalidateQueries({ queryKey: ['late-notice-reviewed', agencyId] }); }
    catch { Alert.alert(t('common.appName'), t('retour.rules.notice.error')); }
  }
  const messagesQuery = useQuery({ queryKey: ['late-messages', agencyId], queryFn: () => fetchLateMessages(agencyId as string), enabled: !!agencyId });
  const [msgFr, setMsgFr] = useState<string | null>(null);
  const [msgAr, setMsgAr] = useState<string | null>(null);
  const [msgSaved, setMsgSaved] = useState(false);
  const defaultFr = fr.locations.late.message.default;
  const defaultAr = ar.locations.late.message.default;
  const shownFr = msgFr ?? messagesQuery.data?.fr ?? defaultFr;
  const shownAr = msgAr ?? messagesQuery.data?.ar ?? defaultAr;
  async function saveMessages(reset: boolean) {
    try {
      await saveLateMessages(agencyId as string, reset ? { fr: null, ar: null } : { fr: shownFr === defaultFr ? null : shownFr, ar: shownAr === defaultAr ? null : shownAr });
      if (reset) { setMsgFr(null); setMsgAr(null); }
      setMsgSaved(true);
      await queryClient.invalidateQueries({ queryKey: ['late-messages', agencyId] });
      await queryClient.invalidateQueries({ queryKey: ['rentals'] });
    } catch { Alert.alert(t('common.appName'), t('retour.rules.message.error')); }
  }
  const [edits, setEdits] = useState<ReturnRules | null>(null);
  const [saved, setSaved] = useState(false);
  const rules = edits ?? rulesQuery.data ?? DEFAULT_RETURN_RULES;
  const [tolerance, setTolerance] = useState<string | null>(null);
  const [rate, setRate] = useState<string | null>(null);

  if (agency.data && agency.data.role !== 'owner') return <Redirect href="/entreprise" />;
  const update = (patch: Partial<ReturnRules>) => { setSaved(false); setEdits({ ...rules, ...patch }); };

  async function submit() {
    const toleranceValue = Number(tolerance ?? rules.toleranceMinutes);
    const rateValue = Number((rate ?? String(rules.feePerHour)).replace(',', '.'));
    if (!Number.isFinite(toleranceValue) || toleranceValue < 0 || !Number.isFinite(rateValue) || rateValue < 0) { Alert.alert(t('common.appName'), t('retour.rules.error')); return; }
    try { await save.mutateAsync({ ...rules, toleranceMinutes: toleranceValue, feePerHour: rateValue }); setSaved(true); }
    catch { Alert.alert(t('common.appName'), t('retour.rules.error')); }
  }

  const grey = '#F4F4F2';
  return (
    <SettingsPage title={t('retour.rules.title')}>
      {rulesQuery.isLoading ? <View className="flex-1 items-center justify-center"><ActivityIndicator color={Palette.primary} /></View> : (
        <ScrollView contentContainerStyle={{ gap: 22, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
          <View style={{ paddingHorizontal: 20 }}>
            <Card gap={0}>
              <SwitchRow label={t('retour.rules.employeesValidate')} value={employeesCanValidate} onChange={(v) => void toggleEmployees(v)} />
            </Card>
          </View>

          <Section title={t('retour.rules.lateTitle')}>
            <Card gap={10}>
              <RadioRows<LateMode> value={rules.lateMode} onChange={(mode) => update({ lateMode: mode })} options={MODES.map((mode) => ({ key: mode, label: t(`retour.rules.modes.${mode}`), hint: t(`retour.rules.modeHints.${mode}`) }))} />
              {rules.lateMode !== 'none' ? (
                <Field label={t('retour.rules.tolerance')} mono keyboardType="phone-pad" value={tolerance ?? String(rules.toleranceMinutes)} onChangeText={(v) => { setSaved(false); setTolerance(v.replace(/\D/g, '')); }} />
              ) : null}
              {rules.lateMode === 'hourly' ? (
                <Field label={t('retour.rules.perHour')} mono keyboardType="phone-pad" value={rate ?? String(rules.feePerHour)} onChangeText={(v) => { setSaved(false); setRate(v.replace(/[^\d.,]/g, '')); }} />
              ) : null}
              {rules.lateMode === 'extend' ? (
                <>
                  <Divider />
                  <RadioRows<'full' | 'prorata'>
                    value={rules.extensionProrata ? 'prorata' : 'full'}
                    onChange={(v) => update({ extensionProrata: v === 'prorata' })}
                    options={[{ key: 'full', label: t('retour.rules.fullDay') }, { key: 'prorata', label: t('retour.rules.prorata') }]}
                  />
                </>
              ) : null}
              {saved ? <SavedLine>{t('retour.rules.saved')}</SavedLine> : null}
              <BlackButton label={t('retour.rules.save')} loading={save.isPending} onPress={submit} />
            </Card>
          </Section>

          <Section title={t('retour.rules.message.title')}>
            <Card>
              <Note>{t('retour.rules.message.variables')}</Note>
              <Field multiline label={t('retour.rules.message.fr')} value={shownFr} onChangeText={(v) => { setMsgSaved(false); setMsgFr(v); }} />
              <Field multiline label={t('retour.rules.message.ar')} value={shownAr} onChangeText={(v) => { setMsgSaved(false); setMsgAr(v); }} />
              <HText weight="bold" size={12} color={Brand.graphite}>{t('retour.rules.message.preview')}</HText>
              <View style={{ gap: 8, borderRadius: 16, backgroundColor: grey, padding: 12 }}>
                <HText size={13} color={Palette.textPrimary}>{fillTemplate(shownFr, fr.retour.rules.message.sample)}</HText>
                <HText size={13} color={Palette.textPrimary}>{fillTemplate(shownAr, ar.retour.rules.message.sample)}</HText>
              </View>
              {msgSaved ? <SavedLine>{t('retour.rules.message.saved')}</SavedLine> : null}
              <BlackButton label={t('retour.rules.message.save')} onPress={() => void saveMessages(false)} />
              <Pressable onPress={() => void saveMessages(true)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center', alignItems: 'center' }}>
                <HText weight="bold" size={13} color={Palette.textSecondary}>{t('retour.rules.message.reset')}</HText>
              </Pressable>
            </Card>
          </Section>

          <Section title={t('retour.rules.notice.title')}>
            <Card>
              <View style={{ gap: 8, borderRadius: 16, backgroundColor: grey, padding: 12 }}>
                {sampleNoticeParagraphs().map((p) => <HText key={p} size={13} color={Palette.textPrimary}>{p}</HText>)}
              </View>
              {reviewed || reviewDone ? <SavedLine>{t(reviewed ? 'retour.rules.notice.reviewed' : 'retour.rules.notice.done')}</SavedLine> : <Note tone="orange">{t('retour.rules.notice.notReviewed')}</Note>}
              {reviewed ? null : <BlackButton label={t('retour.rules.notice.button')} onPress={() => void markReviewed()} />}
            </Card>
          </Section>
        </ScrollView>
      )}
    </SettingsPage>
  );
}
