import { Alert, Switch, View } from 'react-native';

import { Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { Card, Section } from '@/features/profile/profile-ui';
import { useLanguage } from '@/i18n/use-language';

import { useNotificationPreferences, useSaveNotificationPreferences } from './hooks';
import { isPushSupported } from './push';
import { DEFAULT_NOTIFICATION_PREFERENCES, NOTIFICATION_CATEGORIES, type NotificationCategory } from './types';

function SwitchRow({ label, hint, value, onChange, disabled }: { label: string; hint?: string; value: boolean; onChange: (next: boolean) => void; disabled?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48, opacity: disabled ? 0.5 : 1 }}>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <HText weight="bold" size={14} color="#212528">{label}</HText>
        {hint ? <HText size={12} color={Palette.textSecondary}>{hint}</HText> : null}
      </View>
      <Switch value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: '#CA531D', false: '#D9D9D6' }} thumbColor="#FFFFFF" />
    </View>
  );
}

/** Réglages des notifications de l'utilisateur : tout, le push sur ce téléphone, et chaque type. */
export function NotificationSettings({ agencyId }: { agencyId: string | undefined }) {
  const { t } = useLanguage();
  const prefsQuery = useNotificationPreferences(agencyId);
  const save = useSaveNotificationPreferences(agencyId);
  const prefs = prefsQuery.data ?? DEFAULT_NOTIFICATION_PREFERENCES;

  function update(next: Partial<typeof prefs>) {
    save.mutate({ ...prefs, ...next }, { onError: () => Alert.alert(t('common.appName'), t('notifications.prefs.saveError')) });
  }

  function toggleCategory(category: NotificationCategory, on: boolean) {
    update({ mutedCategories: on ? prefs.mutedCategories.filter((c) => c !== category) : [...prefs.mutedCategories, category] });
  }

  return (
    <Section title={t('notifications.prefs.title')}>
      <Card gap={6}>
        <SwitchRow label={t('notifications.prefs.enabled')} hint={t('notifications.prefs.enabledHint')} value={prefs.enabled} onChange={(enabled) => update({ enabled })} />
        <SwitchRow
          label={t('notifications.prefs.push')}
          hint={isPushSupported() ? t('notifications.prefs.pushHint') : t('notifications.prefs.pushUnavailable')}
          value={prefs.pushEnabled}
          onChange={(pushEnabled) => update({ pushEnabled })}
          disabled={!prefs.enabled}
        />
        <View style={{ height: 1, backgroundColor: '#EEEEEC', marginVertical: 6 }} />
        <HText weight="bold" size={12} color={Palette.textSecondary}>{t('notifications.prefs.categories')}</HText>
        {NOTIFICATION_CATEGORIES.map((category) => (
          <SwitchRow
            key={category}
            label={t(`notifications.categories.${category}`)}
            value={!prefs.mutedCategories.includes(category)}
            onChange={(on) => toggleCategory(category, on)}
            disabled={!prefs.enabled}
          />
        ))}
      </Card>
    </Section>
  );
}
