import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Keyboard, Pressable, TextInput, View } from 'react-native';

import { Brand } from '@/constants/theme';
import { requestPasswordReset, resetPasswordWithCode } from '@/features/auth/api';
import { AuthButton, AuthInput, AuthLink, AuthNotice, AuthShell, AuthTitle } from '@/features/auth/auth-shell';
import {
  isPasswordChangeFormValid,
  isValidEmail,
  isValidOtpCode,
  normalizeOtpCode,
  validatePasswordChangeForm,
} from '@/features/auth/validation';
import { useLanguage } from '@/i18n/use-language';
import { safeBack } from '@/lib/navigation';
import { friendlyErrorKey } from '@/lib/user-errors';

/** Bouton « retour » de l'écran sombre : rond discret, flèche blanche qui se retourne en arabe. */
function DarkBackButton() {
  const { t, language } = useLanguage();
  return (
    <Pressable
      onPress={() => safeBack()}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={t('common.back')}
      style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' }}
    >
      <Ionicons name={language === 'ar' ? 'chevron-forward' : 'chevron-back'} size={20} color={Brand.white} />
    </Pressable>
  );
}

/**
 * Mot de passe oublié : 1) saisir l'e-mail, 2) saisir le code reçu et choisir un nouveau mot de passe.
 * Même composition que la connexion (voiture, formulaire ancré en bas, orange doux, jamais de rouge).
 */
export default function ForgotPasswordScreen() {
  const { t, language } = useLanguage();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const confirmRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const passwordErrors = validatePasswordChangeForm({ password, confirmPassword });
  const reveal = { shown: showPasswords, onToggle: () => setShowPasswords((value) => !value), showLabel: t('auth.showPassword'), hideLabel: t('auth.hidePassword') };

  async function handleSendCode() {
    setError(null);
    setInfo(null);
    if (!isValidEmail(email)) {
      setError(t('auth.errors.invalid_email'));
      return;
    }
    Keyboard.dismiss();
    setBusy(true);
    try {
      await requestPasswordReset(email);
      setStep('code');
      setInfo(t('auth.forgot.codeSent'));
    } catch (err) {
      // Message volontairement générique : on ne révèle pas si l'adresse correspond à un compte.
      setError(t(friendlyErrorKey(err, 'auth.forgot.sendError')));
    } finally {
      setBusy(false);
    }
  }

  async function handleReset() {
    setTouched(true);
    setError(null);
    setInfo(null);
    if (!isValidOtpCode(code)) {
      setError(t('auth.invalidCode'));
      return;
    }
    if (!isPasswordChangeFormValid(passwordErrors)) return;

    Keyboard.dismiss();
    setBusy(true);
    try {
      await resetPasswordWithCode(email, code, password);
      router.replace('/');
    } catch {
      setError(t('auth.forgot.resetError'));
    } finally {
      setBusy(false);
    }
  }

  async function handleResend() {
    setError(null);
    setInfo(null);
    try {
      await requestPasswordReset(email);
      setInfo(t('auth.codeResent'));
    } catch {
      setError(t('auth.forgot.sendError'));
    }
  }

  return (
    <AuthShell left={<DarkBackButton />}>
      <AuthTitle title={t('auth.forgot.title')} subtitle={step === 'email' ? t('auth.forgot.subtitleEmail') : t('auth.forgot.subtitleCode')} />

      {step === 'email' ? (
        <>
          <AuthInput
            fieldKey="email"
            label={t('auth.email')}
            value={email}
            onChangeText={setEmail}
            icon="mail-outline"
            invalid={!!error}
            keyboardType="email-address"
            autoComplete="email"
            returnKeyType="go"
            onSubmitEditing={() => void handleSendCode()}
            testID="forgot-email"
          />
          <AuthNotice message={error} />
          <View style={{ marginTop: 14 }}>
            <AuthButton label={busy ? t('auth.forgot.sending') : t('auth.forgot.sendCode')} onPress={() => void handleSendCode()} disabled={!email} busy={busy} rtl={language === 'ar'} />
          </View>
        </>
      ) : (
        <>
          <AuthInput
            fieldKey="code"
            label={t('auth.forgot.codeLabel')}
            placeholder="123456"
            value={code}
            onChangeText={(value) => setCode(normalizeOtpCode(value))}
            icon="keypad-outline"
            invalid={!!error && !info}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            testID="forgot-code"
          />
          <View style={{ height: 14 }} />
          <AuthInput
            fieldKey="password"
            label={t('auth.forgot.newPassword')}
            value={password}
            onChangeText={setPassword}
            icon="lock-closed-outline"
            secure
            reveal={reveal}
            autoComplete="new-password"
            returnKeyType="next"
            onSubmitEditing={() => confirmRef.current?.focus()}
            inputRef={passwordRef}
            fieldError={touched && passwordErrors.password ? t(`auth.errors.${passwordErrors.password}`) : undefined}
            testID="forgot-password"
          />
          <View style={{ height: 14 }} />
          <AuthInput
            fieldKey="confirm"
            label={t('auth.confirmPassword')}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            icon="lock-closed-outline"
            secure
            reveal={reveal}
            autoComplete="new-password"
            returnKeyType="go"
            onSubmitEditing={() => void handleReset()}
            inputRef={confirmRef}
            fieldError={touched && passwordErrors.confirmPassword ? t(`auth.errors.${passwordErrors.confirmPassword}`) : undefined}
            testID="forgot-confirm"
          />
          <AuthNotice message={error ?? info} tone={error ? 'error' : 'info'} />
          <View style={{ marginTop: 14 }}>
            <AuthButton label={busy ? t('auth.forgot.resetting') : t('auth.forgot.reset')} onPress={() => void handleReset()} busy={busy} rtl={language === 'ar'} />
          </View>
          <AuthLink onPress={() => void handleResend()} link={t('auth.resendCode')} />
        </>
      )}
    </AuthShell>
  );
}
