import { useEffect, useState } from 'react';
import { Alert, Pressable, Switch, View } from 'react-native';

import { useSession } from '@/features/auth/session-context';
import { HText } from '@/features/dashboard/home-ui';
import { Card, Section } from '@/features/profile/profile-ui';
import { useLanguage } from '@/i18n/use-language';

import { registerWebPushSubscription } from './api';
import { useNotificationPreferences, useSaveNotificationPreferences } from './hooks';
import { isPushSupported } from './push';
import { getWebPushState, subscribeWebPush, type WebPushState } from './web-push';
import { DEFAULT_NOTIFICATION_PREFERENCES, NOTIFICATION_CATEGORIES, type NotificationCategory } from './types';

function SwitchRow({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (next: boolean) => void; disabled?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48, opacity: disabled ? 0.5 : 1 }}>
      <HText weight="bold" size={14} color="#212528" style={{ flex: 1 }}>{label}</HText>
      <Switch value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: '#CA531D', false: '#D9D9D6' }} thumbColor="#FFFFFF" />
    </View>
  );
}

/** Version web installée : bouton « Activer les notifications » (l'autorisation doit suivre un appui, exigé par iPhone). */
function WebPushRow({ disabled }: { disabled: boolean }) {
  const { t } = useLanguage();
  const { session } = useSession();
  const [state, setState] = useState<WebPushState>('unsupported');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getWebPushState().then(setState).catch(() => setState('unsupported'));
  }, []);

  if (state === 'unsupported') return null;

  async function enable() {
    if (!session) return;
    setBusy(true);
    setMessage(null);
    try {
      const subscription = await subscribeWebPush();
      if (!subscription) {
        setState(await getWebPushState());
        setMessage(t('notifications.prefs.web.denied'));
      } else {
        await registerWebPushSubscription(subscription, session.user.id);
        setState('enabled');
      }
    } catch {
      setMessage(t('notifications.prefs.web.error'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 6, paddingVertical: 8, opacity: disabled ? 0.5 : 1 }}>
      <HText weight="bold" size={14} color="#212528">{t('notifications.prefs.web.title')}</HText>
      <HText size={12} color="#6B7377">{t('notifications.prefs.web.hint')}</HText>
      {state === 'enabled' ? (
        <HText weight="semibold" size={13} color="#CA531D">{t('notifications.prefs.web.enabled')}</HText>
      ) : state === 'needs_install' ? (
        <HText size={13} color="#A8431A">{t('notifications.prefs.web.needsInstall')}</HText>
      ) : state === 'denied' ? (
        <HText size={13} color="#A8431A">{t('notifications.prefs.web.denied')}</HText>
      ) : (
        <Pressable onPress={enable} disabled={disabled || busy} accessibilityRole="button" style={{ alignSelf: 'flex-start', minHeight: 44, borderRadius: 22, paddingHorizontal: 18, justifyContent: 'center', backgroundColor: '#202527', opacity: busy ? 0.6 : 1 }}>
          <HText weight="semibold" size={13} color="#FFFFFF">{t('notifications.prefs.web.enable')}</HText>
        </Pressable>
      )}
      {message ? <HText size={12} color="#A8431A">{message}</HText> : null}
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
      <Card gap={0}>
        <SwitchRow label={t('notifications.prefs.enabled')} value={prefs.enabled} onChange={(enabled) => update({ enabled })} />
        {isPushSupported() ? (
          <SwitchRow label={t('notifications.prefs.push')} value={prefs.pushEnabled} onChange={(pushEnabled) => update({ pushEnabled })} disabled={!prefs.enabled} />
        ) : null}
        <WebPushRow disabled={!prefs.enabled} />
        <View style={{ height: 1, backgroundColor: '#EEEEEC', marginVertical: 6 }} />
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
