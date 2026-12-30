import { Redirect, router } from 'expo-router';
import { useRef, useState } from 'react';
import { Keyboard, TextInput, View } from 'react-native';

import { resendSignupCode, signUpWithEmail, verifySignupCode } from '@/features/auth/api';
import { AuthBackButton, AuthButton, AuthInput, AuthLink, AuthNotice, AuthShell, AuthTitle } from '@/features/auth/auth-shell';
import { useSession } from '@/features/auth/session-context';
import {
  isSignupFormValid,
  isValidOtpCode,
  normalizeOtpCode,
  validateSignupForm,
  type SignupFormValues,
} from '@/features/auth/validation';
import { useLanguage } from '@/i18n/use-language';
import { userErrorMessage } from '@/lib/user-errors';

const EMPTY_VALUES: SignupFormValues = { prenom: '', nom: '', email: '', password: '', confirmPassword: '' };

type InputHandle = React.ComponentRef<typeof TextInput>;

/**
 * Création de compte : même composition que la connexion (voiture, formulaire ancré en bas, orange doux, jamais de rouge).
 * Étape 1 : identité + e-mail + mot de passe ; étape 2 : code de confirmation reçu par e-mail. La logique est inchangée.
 */
export default function SignupScreen() {
  const { session } = useSession();
  const { t, language } = useLanguage();
  const [values, setValues] = useState<SignupFormValues>(EMPTY_VALUES);
  const [showPasswords, setShowPasswords] = useState(false);
  const [touched, setTouched] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [awaitingCode, setAwaitingCode] = useState(false);
  const [code, setCode] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [resendMessage, setResendMessage] = useState<string | null>(null);

  const nomRef = useRef<InputHandle>(null);
  const emailRef = useRef<InputHandle>(null);
  const passwordRef = useRef<InputHandle>(null);
  const confirmRef = useRef<InputHandle>(null);
  const rtl = language === 'ar';

  const errors = validateSignupForm(values);
  const reveal = { shown: showPasswords, onToggle: () => setShowPasswords((value) => !value), showLabel: t('auth.showPassword'), hideLabel: t('auth.hidePassword') };
  const fieldError = (key: keyof SignupFormValues) => (touched && errors[key] ? t(`auth.errors.${errors[key]}`) : undefined);

  function update<K extends keyof SignupFormValues>(key: K, value: SignupFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit() {
    setTouched(true);
    setError(null);
    if (!isSignupFormValid(errors)) return;

    Keyboard.dismiss();
    setIsSubmitting(true);
    try {
      const hasSession = await signUpWithEmail(values.email.trim(), values.password, {
        prenom: values.prenom,
        nom: values.nom,
      });
      if (hasSession) {
        router.replace('/onboarding');
      } else {
        setAwaitingCode(true);
      }
    } catch (err) {
      setError(userErrorMessage(err, t));
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleVerify() {
    setVerifyError(null);
    setResendMessage(null);
    if (!isValidOtpCode(code)) {
      setVerifyError(t('auth.invalidCode'));
      return;
    }

    Keyboard.dismiss();
    setIsVerifying(true);
    try {
      await verifySignupCode(values.email.trim(), code);
      router.replace('/onboarding');
    } catch {
      setVerifyError(t('auth.invalidCode'));
    } finally {
      setIsVerifying(false);
    }
  }

  async function handleResend() {
    setResendMessage(null);
    setVerifyError(null);
    try {
      await resendSignupCode(values.email.trim());
      setResendMessage(t('auth.codeResent'));
    } catch {
      setVerifyError(t('auth.genericError'));
    }
  }

  if (session) {
    return <Redirect href="/accueil" />;
  }

  if (awaitingCode) {
    return (
      <AuthShell left={<AuthBackButton />}>
        <AuthTitle title={t('auth.confirmEmailTitle')} subtitle={t('auth.confirmEmailBody')} />
        <AuthInput
          fieldKey="code"
          label={t('auth.code')}
          placeholder="123456"
          value={code}
          onChangeText={(value) => setCode(normalizeOtpCode(value))}
          icon="keypad-outline"
          invalid={!!verifyError}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          testID="signup-code"
        />
        <AuthNotice message={verifyError ?? resendMessage} tone={verifyError ? 'error' : 'info'} />
        <View style={{ marginTop: 14 }}>
          <AuthButton label={isVerifying ? t('auth.verifying') : t('auth.verify')} onPress={() => void handleVerify()} busy={isVerifying} rtl={rtl} />
        </View>
        <AuthLink onPress={() => void handleResend()} link={t('auth.resendCode')} />
      </AuthShell>
    );
  }

  return (
    <AuthShell left={<AuthBackButton />}>
      <AuthTitle title={t('auth.signUpTitle')} subtitle={t('auth.signUpSubtitle')} />

      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <AuthInput
            fieldKey="prenom"
            label={t('auth.prenom')}
            value={values.prenom}
            onChangeText={(v) => update('prenom', v)}
            icon="person-outline"
            autoCapitalize="words"
            autoComplete="given-name"
            returnKeyType="next"
            onSubmitEditing={() => nomRef.current?.focus()}
            fieldError={fieldError('prenom')}
            testID="signup-prenom"
          />
        </View>
        <View style={{ flex: 1 }}>
          <AuthInput
            fieldKey="nom"
            label={t('auth.nom')}
            value={values.nom}
            onChangeText={(v) => update('nom', v)}
            icon="person-outline"
            autoCapitalize="words"
            autoComplete="family-name"
            returnKeyType="next"
            onSubmitEditing={() => emailRef.current?.focus()}
            inputRef={nomRef}
            fieldError={fieldError('nom')}
            testID="signup-nom"
          />
        </View>
      </View>
      <View style={{ height: 14 }} />
      <AuthInput
        fieldKey="email"
        label={t('auth.email')}
        value={values.email}
        onChangeText={(v) => update('email', v)}
        icon="mail-outline"
        keyboardType="email-address"
        autoComplete="email"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        inputRef={emailRef}
        fieldError={fieldError('email')}
        testID="signup-email"
      />
      <View style={{ height: 14 }} />
      <AuthInput
        fieldKey="password"
        label={t('auth.password')}
        value={values.password}
        onChangeText={(v) => update('password', v)}
        icon="lock-closed-outline"
        secure
        reveal={reveal}
        autoComplete="new-password"
        returnKeyType="next"
        onSubmitEditing={() => confirmRef.current?.focus()}
        inputRef={passwordRef}
        fieldError={fieldError('password')}
        testID="signup-password"
      />
      <View style={{ height: 14 }} />
      <AuthInput
        fieldKey="confirm"
        label={t('auth.confirmPassword')}
        value={values.confirmPassword}
        onChangeText={(v) => update('confirmPassword', v)}
        icon="lock-closed-outline"
        secure
        reveal={reveal}
        autoComplete="new-password"
        returnKeyType="go"
        onSubmitEditing={() => void handleSubmit()}
        inputRef={confirmRef}
        fieldError={fieldError('confirmPassword')}
        testID="signup-confirm"
      />

      <AuthNotice message={error} />
      <View style={{ marginTop: 14 }}>
        <AuthButton label={isSubmitting ? t('auth.signingUp') : t('auth.signUp')} onPress={() => void handleSubmit()} busy={isSubmitting} rtl={rtl} />
      </View>
      <AuthLink onPress={() => router.replace('/login')} prefix={t('auth.haveAccountPrefix')} link={t('auth.signIn')} />
    </AuthShell>
  );
}
