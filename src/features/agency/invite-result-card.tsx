import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Linking, Pressable, View } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import { MONO } from '@/features/customers/list/list-ui';
import { HText } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

import { formatInviteCode } from './invite-code';
import type { InviteResult } from './types';

/**
 * Affiche le code d'une invitation fraîchement créée / renvoyée. Le code n'est
 * stocké nulle part en clair : c'est la seule occasion de le voir.
 */
export function InviteResultCard({ result, onDone }: { result: InviteResult; onDone: () => void }) {
  const { t, language } = useLanguage();
  const [copied, setCopied] = useState(false);

  const code = formatInviteCode(result.code);
  const date = new Date(result.expiresAt).toLocaleDateString(language === 'ar' ? 'ar-MA' : 'fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const message = t('equipe.invite.whatsappMessage', {
    prenom: result.prenom,
    agency: result.agencyName,
    role: t(`equipe.roles.${result.role}`),
    email: result.email,
    code,
    date,
  });

  const emailLine = result.emailSent
    ? t('equipe.invite.emailSent', { email: result.email })
    : result.emailError === 'smtp_send_failed'
      ? t('equipe.invite.emailFailed')
      : t('equipe.invite.emailNotConfigured');

  return (
    <View style={{ gap: 12 }}>
      <View style={{ borderRadius: 28, backgroundColor: '#212528', padding: 20, gap: 10, alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name="checkmark-circle" size={20} color="#EC7A45" />
          <HText weight="bold" size={14} color={Brand.white}>{t('equipe.invite.createdFor', { name: `${result.prenom} ${result.nom}`.trim() })}</HText>
        </View>
        <HText size={12} color="rgba(255,255,255,0.65)">{t('equipe.invite.codeLabel')}</HText>
        <HText weight="bold" size={30} color="#EC7A45" selectable style={{ fontFamily: MONO, letterSpacing: 3 }}>{code}</HText>
        <HText size={12} color="rgba(255,255,255,0.65)" style={{ textAlign: 'center' }}>{t('equipe.invite.codeHint', { email: result.email, date })}</HText>
      </View>

      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 4 }}>
        <Ionicons name={result.emailSent ? 'mail' : 'mail-unread-outline'} size={16} color={result.emailSent ? Palette.textSecondary : '#A8431A'} style={{ marginTop: 1 }} />
        <HText size={12} color={result.emailSent ? Palette.textSecondary : '#A8431A'} style={{ flex: 1 }}>{emailLine}</HText>
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Pressable
          onPress={async () => { await Clipboard.setStringAsync(code); setCopied(true); }}
          accessibilityRole="button"
          style={{ flex: 1, minHeight: 52, borderRadius: 26, backgroundColor: '#F0F0EE', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}
        >
          <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={17} color={Brand.graphite} />
          <HText weight="bold" size={14} color={Brand.graphite}>{copied ? t('equipe.invite.copied') : t('equipe.invite.copy')}</HText>
        </Pressable>
        <Pressable
          onPress={() => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(message)}`)}
          accessibilityRole="button"
          style={{ flex: 1, minHeight: 52, borderRadius: 26, backgroundColor: '#212528', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}
        >
          <Ionicons name="logo-whatsapp" size={17} color="#EC7A45" />
          <HText weight="bold" size={14} color={Brand.white}>{t('equipe.invite.whatsapp')}</HText>
        </Pressable>
      </View>

      <Pressable onPress={onDone} accessibilityRole="button" style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 }}>
        <HText weight="bold" size={14} color={Palette.textSecondary}>{t('equipe.invite.done')}</HText>
      </Pressable>
    </View>
  );
}
