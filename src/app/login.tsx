import { Redirect, router } from 'expo-router';
import { useRef, useState } from 'react';
import { Keyboard, Pressable, TextInput, View } from 'react-native';

import { Logo } from '@/components/logo';
import { Brand } from '@/constants/theme';
import { signInWithEmail } from '@/features/auth/api';
import { AuthButton, AuthInput, AuthLink, AuthNotice, AuthShell, AuthTitle } from '@/features/auth/auth-shell';
import { useSession } from '@/features/auth/session-context';
import { HText } from '@/features/dashboard/home-ui';
import { friendlyErrorKey } from '@/lib/user-errors';
import { useLanguage } from '@/i18n/use-language';

/**
 * Connexion : fond graphite, la voiture de l'app centrée qui sort de l'ombre, logo discret et langue en haut, puis le
 * formulaire posé directement sur la page (pas de carte). Rien en rouge : l'erreur est en orange doux.
 */
export default function LoginScreen() {
  const { session } = useSession();
  const { language, t } = useLanguage();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  async function handleSubmit() {
    if (isSubmitting || !email || !password) return;
    setError(null);
    // Clavier fermé : le formulaire reprend sa place et le message (ou la connexion) est bien visible.
    Keyboard.dismiss();
    setIsSubmitting(true);
    try {
      await signInWithEmail(email.trim(), password);
    } catch (err) {
      console.warn('Échec de connexion Supabase :', err);
      setError(t(friendlyErrorKey(err)));
    } finally {
      setIsSubmitting(false);
    }
  }

  if (session) {
    return <Redirect href="/accueil" />;
  }

  return (
    <AuthShell left={<Logo tone="light" size={54} wordSize={30} />}>
      <AuthTitle title={t('auth.title')} />

      <AuthInput
        fieldKey="email"
        label={t('auth.email')}
        value={email}
        onChangeText={setEmail}
        icon="mail-outline"
        invalid={!!error}
        keyboardType="email-address"
        autoComplete="email"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        testID="login-email"
      />
      <View style={{ height: 14 }} />
      <AuthInput
        fieldKey="password"
        label={t('auth.password')}
        value={password}
        onChangeText={setPassword}
        icon="lock-closed-outline"
        invalid={!!error}
        secure
        reveal={{ shown: showPassword, onToggle: () => setShowPassword((value) => !value), showLabel: t('auth.showPassword'), hideLabel: t('auth.hidePassword') }}
        autoComplete="password"
        returnKeyType="go"
        onSubmitEditing={() => void handleSubmit()}
        inputRef={passwordRef}
        testID="login-password"
      />

      <AuthNotice message={error} />

      <Pressable onPress={() => router.push('/mot-de-passe-oublie')} accessibilityRole="link" hitSlop={8} style={{ alignSelf: 'flex-end', marginTop: 2 }}>
        <HText weight="medium" size={13} color={Brand.orangeLight}>
          {t('auth.forgot.link')}
        </HText>
      </Pressable>

      <View style={{ marginTop: 14 }}>
        <AuthButton label={isSubmitting ? t('auth.signingIn') : t('auth.signIn')} onPress={() => void handleSubmit()} disabled={!email || !password} busy={isSubmitting} rtl={language === 'ar'} />
      </View>

      <AuthLink onPress={() => router.push('/signup')} prefix={t('auth.noAccountPrefix')} link={t('auth.noAccountLink')} />
    </AuthShell>
  );
}
