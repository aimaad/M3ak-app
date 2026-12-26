import { useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';

import { FormField, InfoBanner, SAVE_BAR_SPACE, SaveBar } from '@/components/form';
import { Palette } from '@/constants/theme';
import { useMyAgency } from '@/features/agency/hooks';
import { HText } from '@/features/dashboard/home-ui';
import { useDueRules, useSaveDueRules } from '@/features/due-rules/hooks';
import { changedKinds, draftFromRules, toRule, validateRuleDraft, type RuleDraft } from '@/features/due-rules/logic';
import { LEGAL_RULE_KINDS, MAINTENANCE_RULE_KINDS, type DueRule, type DueRuleKind } from '@/features/due-rules/types';
import { Card, Section } from '@/features/profile/profile-ui';
import { Note, SettingsPage, SwitchRow } from '@/features/profile/settings-ui';
import { useLanguage } from '@/i18n/use-language';

/**
 * Règles d'échéances de l'agence : quoi surveiller et à quel rythme. Les entretiens activés sont créés « À compléter » à l'ajout d'un véhicule
 * (jamais de date inventée). Les valeurs proposées sont INDICATIVES : les préconisations du constructeur et l'état réel du véhicule priment.
 * Propriétaire et responsables seulement ; une seule barre d'enregistrement.
 */
export default function DueRulesScreen() {
  const { t } = useLanguage();
  const { rules, isLoading } = useDueRules();
  if (isLoading) {
    return (
      <SettingsPage title={t('dueRules.title')}>
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={Palette.primary} />
        </View>
      </SettingsPage>
    );
  }
  return <DueRulesForm rules={rules} />;
}

function DueRulesForm({ rules }: { rules: DueRule[] }) {
  const { t } = useLanguage();
  const agency = useMyAgency();
  const save = useSaveDueRules();
  const canEdit = agency.data?.role === 'owner' || agency.data?.role === 'manager';
  const [initial, setInitial] = useState<RuleDraft>(() => draftFromRules(rules));
  const [draft, setDraft] = useState<RuleDraft>(initial);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const errors = validateRuleDraft(draft);
  const changed = changedKinds(initial, draft);
  const set = (kind: DueRuleKind, patch: Partial<RuleDraft[DueRuleKind]>) => setDraft({ ...draft, [kind]: { ...draft[kind], ...patch } });

  function persist() {
    setSubmitted(true);
    setError(null);
    if (Object.keys(errors).length > 0 || !agency.data || !draft) return;
    const current = draft;
    save.mutate(
      { agencyId: agency.data.agencyId, rules: changed.map((kind) => toRule(kind, current)) },
      { onSuccess: () => { setInitial(current); setSubmitted(false); }, onError: () => setError(t('dueRules.saveError')) }
    );
  }

  const field = (kind: DueRuleKind) => (
    <>
      <FormField label={t('dueRules.everyKm')} value={draft[kind].km} onChangeText={(value) => set(kind, { km: value.replace(/\D/g, '') })} thousands unit="km" placeholder={t('dueRules.none')} locked={!canEdit} lockedReason={t('dueRules.readOnly')} error={submitted && errors[kind] === 'invalid_km' ? t('dueRules.errKm') : undefined} showError={submitted} />
      <FormField label={t('dueRules.everyMonths')} value={draft[kind].months} onChangeText={(value) => set(kind, { months: value.replace(/\D/g, '').slice(0, 3) })} keyboardType="number-pad" unit={t('dueRules.months')} placeholder={t('dueRules.none')} locked={!canEdit} lockedReason={t('dueRules.readOnly')} error={submitted && errors[kind] === 'invalid_months' ? t('dueRules.errMonths') : undefined} showError={submitted} />
    </>
  );

  return (
    <SettingsPage title={t('dueRules.title')}>
      <ScrollView contentContainerStyle={{ gap: 22, paddingBottom: SAVE_BAR_SPACE + 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ paddingHorizontal: 20, gap: 10 }}>
          <InfoBanner strong={t('dueRules.bannerStrong')} muted={t('dueRules.bannerMuted')} />
          {!canEdit ? <Note>{t('dueRules.readOnly')}</Note> : null}
        </View>

        <Section title={t('dueRules.maintenance')}>
          <View style={{ gap: 12 }}>
            {MAINTENANCE_RULE_KINDS.map((kind) => (
              <Card key={kind} gap={4}>
                <SwitchRow
                  label={t(`maintenance.types.${kind}`)}
                  value={draft[kind].enabled}
                  disabled={!canEdit}
                  accessibilityLabel={canEdit ? t('dueRules.switch', { name: t(`maintenance.types.${kind}`) }) : undefined}
                  onChange={(on) => set(kind, { enabled: on })}
                />
                {draft[kind].enabled ? field(kind) : null}
              </Card>
            ))}
          </View>
        </Section>

        <Section title={t('dueRules.legal')}>
          <Card gap={0}>
            {LEGAL_RULE_KINDS.map((kind) => (
              <SwitchRow key={kind} label={t(`vehicleDetail.compliance.kind.${kind}`)} value={draft[kind].enabled} disabled={!canEdit} accessibilityLabel={canEdit ? t('dueRules.switch', { name: t(`vehicleDetail.compliance.kind.${kind}`) }) : undefined} onChange={(on) => set(kind, { enabled: on })} />
            ))}
          </Card>
        </Section>

        {error ? (
          <View style={{ paddingHorizontal: 20 }}>
            <HText size={13} weight="semibold" color="#A8431A" accessibilityRole="alert">{error}</HText>
          </View>
        ) : null}
      </ScrollView>
      {canEdit ? (
        <SaveBar
          changes={changed.map((kind) => (MAINTENANCE_RULE_KINDS.includes(kind) ? t(`maintenance.types.${kind}`) : t(`vehicleDetail.compliance.kind.${kind}`)))}
          onSave={persist}
          onCancel={() => { setDraft(initial); setSubmitted(false); setError(null); }}
          busy={save.isPending}
        />
      ) : null}
    </SettingsPage>
  );
}
