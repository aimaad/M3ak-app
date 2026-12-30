import { Ionicons } from '@expo/vector-icons';
import { Redirect, router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { Logo } from '@/components/logo';
import { Brand, Palette } from '@/constants/theme';
import { signInWithEmail } from '@/features/auth/api';
import { useSession } from '@/features/auth/session-context';
import { HText } from '@/features/dashboard/home-ui';
import { friendlyErrorKey } from '@/lib/user-errors';
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '@/i18n';
import { useLanguage } from '@/i18n/use-language';

const LANGUAGE_LABEL_KEY: Record<SupportedLanguage, 'french' | 'arabic'> = {
  fr: 'french',
  ar: 'arabic',
};

type TextInputHandle = React.ComponentRef<typeof TextInput>;

const FIELD_BG = '#F4F4F2';
const ORANGE_SOFT = '#FFF3EB';
const ORANGE_TEXT = '#A8431A';

/** Anneaux concentriques autour du logo : un écho des ondes de la marque (aucune ombre, aucun dégradé). */
function Rings() {
  return (
    <Svg width={320} height={320} viewBox="0 0 320 320" style={{ position: 'absolute' }} pointerEvents="none">
      {[88, 118, 148].map((r, index) => (
        <Circle key={r} cx={160} cy={160} r={r} fill="none" stroke={index === 0 ? 'rgba(236,122,69,0.5)' : `rgba(255,255,255,${index === 1 ? 0.1 : 0.05})`} strokeWidth={index === 0 ? 2 : 1.5} />
      ))}
    </Svg>
  );
}

type InputProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  icon: keyof typeof Ionicons.glyphMap;
  testID: string;
  secure?: boolean;
  reveal?: { shown: boolean; onToggle: () => void; showLabel: string; hideLabel: string };
  keyboardType?: 'email-address' | 'default';
  autoComplete?: 'email' | 'password';
  returnKeyType?: 'next' | 'go';
  onSubmitEditing?: () => void;
  inputRef?: React.RefObject<TextInputHandle | null>;
};

/** Champ de connexion : icône, texte, et pour le mot de passe un œil pour l'afficher ou le masquer. */
function LoginInput({ label, value, onChangeText, icon, testID, secure, reveal, keyboardType = 'default', autoComplete, returnKeyType, onSubmitEditing, inputRef }: InputProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <HText weight="bold" size={12} color={Brand.graphite}>
        {label}
      </HText>
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, borderRadius: 18, backgroundColor: FIELD_BG, borderWidth: 1.5, borderColor: focused ? Brand.orangeLight : 'transparent', paddingHorizontal: 14, gap: 10 }}>
        <Ionicons name={icon} size={19} color={focused ? Brand.orangeLight : Palette.textSecondary} />
        <TextInput
          ref={inputRef}
          testID={testID}
          accessibilityLabel={label}
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={secure && !reveal?.shown}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={autoComplete}
          keyboardType={keyboardType}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={{ flex: 1, fontSize: 16, color: Palette.textPrimary, paddingVertical: 14 }}
        />
        {reveal ? (
          <Pressable onPress={reveal.onToggle} hitSlop={10} accessibilityRole="button" accessibilityLabel={reveal.shown ? reveal.hideLabel : reveal.showLabel}>
            <Ionicons name={reveal.shown ? 'eye-off-outline' : 'eye-outline'} size={20} color={Palette.textSecondary} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Bouton plein : le fond est porté par une View (un Pressable à style dynamique perd sa couleur avec NativeWind). */
function PillButton({ label, onPress, disabled, busy, rtl }: { label: string; onPress: () => void; disabled?: boolean; busy?: boolean; rtl: boolean }) {
  const [pressed, setPressed] = useState(false);
  return (
    <Pressable onPress={onPress} onPressIn={() => setPressed(true)} onPressOut={() => setPressed(false)} disabled={disabled || busy} accessibilityRole="button" accessibilityState={{ disabled: !!disabled, busy: !!busy }}>
      <View style={{ minHeight: 60, borderRadius: 30, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: Brand.orangeLight, opacity: disabled ? 0.45 : pressed ? 0.88 : 1 }}>
        {busy ? (
          <ActivityIndicator color={Brand.white} />
        ) : (
          <>
            <HText weight="bold" size={17} color={Brand.white}>
              {label}
            </HText>
            <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.25)' }}>
              <Ionicons name={rtl ? 'arrow-back' : 'arrow-forward'} size={18} color={Brand.white} />
            </View>
          </>
        )}
      </View>
    </Pressable>
  );
}

/**
 * Connexion : écran graphite (logo, accroche, trois atouts) et carte blanche avec les champs, comme le reste de l'app.
 * Aucune couleur rouge : l'erreur s'affiche en orange doux.
 */
export default function LoginScreen() {
  const { session } = useSession();
  const { language, changeLanguage, t } = useLanguage();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const passwordRef = useRef<TextInputHandle>(null);
  const insets = useSafeAreaInsets();
  const rtl = language === 'ar';

  async function handleSubmit() {
    if (isSubmitting || !email || !password) return;
    setError(null);
    setIsSubmitting(true);
    try {
      await signInWithEmail(email.trim(), password);
    } catch (err) {
      console.error('Échec de connexion Supabase :', err);
      setError(t(friendlyErrorKey(err)));
    } finally {
      setIsSubmitting(false);
    }
  }

  if (session) {
    return <Redirect href="/accueil" />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: Brand.graphite }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} bounces={false}>
          {/* Langue : un petit sélecteur à deux choix */}
          <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 22, flexDirection: 'row', justifyContent: 'flex-end' }}>
            <View style={{ flexDirection: 'row', borderRadius: 999, padding: 3, backgroundColor: 'rgba(255,255,255,0.1)' }}>
              {SUPPORTED_LANGUAGES.map((code) => {
                const selected = code === language;
                return (
                  <Pressable key={code} onPress={() => changeLanguage(code)} accessibilityRole="button" accessibilityState={{ selected }}>
                    <View style={{ borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: selected ? Brand.orangeLight : 'transparent' }}>
                      <HText weight="semibold" size={13} color={selected ? Brand.white : Brand.mutedOnDark}>
                        {t(`common.${LANGUAGE_LABEL_KEY[code]}`)}
                      </HText>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Marque : le logo au centre des anneaux */}
          <View style={{ flex: 1, minHeight: 150, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            <Rings />
            <Logo tone="light" size={78} />
            <HText size={14} color={Brand.mutedOnDark} style={{ textAlign: 'center', marginTop: 16, paddingHorizontal: 40 }} accessibilityRole="header">
              {t('auth.subtitle')}
            </HText>
          </View>

          {/* Panneau blanc collé en bas de l'écran */}
          <View style={{ borderTopLeftRadius: 36, borderTopRightRadius: 36, backgroundColor: Brand.white, paddingTop: 26, paddingHorizontal: 22, paddingBottom: insets.bottom + 14, gap: 14 }}>
            <LoginInput
              label={t('auth.email')}
              value={email}
              onChangeText={setEmail}
              icon="mail-outline"
              keyboardType="email-address"
              autoComplete="email"
              returnKeyType="next"
              onSubmitEditing={() => passwordRef.current?.focus()}
              testID="login-email"
            />
            <LoginInput
              label={t('auth.password')}
              value={password}
              onChangeText={setPassword}
              icon="lock-closed-outline"
              secure
              reveal={{ shown: showPassword, onToggle: () => setShowPassword((value) => !value), showLabel: t('auth.showPassword'), hideLabel: t('auth.hidePassword') }}
              autoComplete="password"
              returnKeyType="go"
              onSubmitEditing={() => void handleSubmit()}
              inputRef={passwordRef}
              testID="login-password"
            />

            <Pressable onPress={() => router.push('/mot-de-passe-oublie')} accessibilityRole="link" hitSlop={8} style={{ alignSelf: 'flex-end' }}>
              <HText weight="semibold" size={13} color={ORANGE_TEXT}>
                {t('auth.forgot.link')}
              </HText>
            </Pressable>

            {error ? (
              <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderRadius: 16, borderWidth: 1, borderColor: Brand.orangeLight, backgroundColor: ORANGE_SOFT, paddingHorizontal: 14, paddingVertical: 10 }}>
                <Ionicons name="alert-circle-outline" size={18} color={ORANGE_TEXT} style={{ marginTop: 1 }} />
                <HText size={13} color={ORANGE_TEXT} style={{ flex: 1 }}>
                  {error}
                </HText>
              </View>
            ) : null}

            <PillButton label={isSubmitting ? t('auth.signingIn') : t('auth.signIn')} onPress={() => void handleSubmit()} disabled={!email || !password} busy={isSubmitting} rtl={rtl} />

            <Pressable onPress={() => router.push('/signup')} accessibilityRole="link" style={{ alignItems: 'center', paddingVertical: 6 }}>
              <HText weight="semibold" size={14} color={ORANGE_TEXT}>
                {t('auth.noAccountHint')}
              </HText>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
