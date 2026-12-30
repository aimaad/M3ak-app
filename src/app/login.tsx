import { Ionicons } from '@expo/vector-icons';
import { Redirect, router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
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

const FEATURES = [
  { key: 'inspection', icon: 'camera-outline' },
  { key: 'chat', icon: 'chatbubbles-outline' },
  { key: 'alerts', icon: 'notifications-outline' },
] as const;

type TextInputHandle = React.ComponentRef<typeof TextInput>;

const FIELD_BG = '#F4F4F2';
const ORANGE_SOFT = '#FFF3EB';
const ORANGE_TEXT = '#A8431A';

/** Anneaux concentriques en fond : un écho discret des ondes du logo (aucune ombre, aucun dégradé). */
function Rings() {
  return (
    <Svg width={360} height={360} viewBox="0 0 360 360" style={{ position: 'absolute', top: -120, end: -150 }} pointerEvents="none">
      {[70, 110, 150, 190].map((r, index) => (
        <Circle key={r} cx={180} cy={180} r={r} fill="none" stroke={index === 0 ? 'rgba(236,122,69,0.35)' : 'rgba(255,255,255,0.07)'} strokeWidth={index === 0 ? 2 : 1.5} />
      ))}
    </Svg>
  );
}

type InputProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  icon: keyof typeof Ionicons.glyphMap;
  placeholder?: string;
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
function LoginInput({ label, value, onChangeText, icon, placeholder, testID, secure, reveal, keyboardType = 'default', autoComplete, returnKeyType, onSubmitEditing, inputRef }: InputProps) {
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
          placeholder={placeholder}
          placeholderTextColor={Palette.textSecondary}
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
function PillButton({ label, onPress, disabled, busy, variant }: { label: string; onPress: () => void; disabled?: boolean; busy?: boolean; variant: 'primary' | 'outline' }) {
  const [pressed, setPressed] = useState(false);
  const primary = variant === 'primary';
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
    >
      <View
        style={{
          minHeight: 58,
          borderRadius: 29,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: primary ? Brand.orangeLight : Brand.white,
          borderWidth: primary ? 0 : 1.5,
          borderColor: Palette.border,
          opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
        }}
      >
        {busy ? <ActivityIndicator color={primary ? Brand.white : Brand.graphite} /> : (
          <HText weight="bold" size={16} color={primary ? Brand.white : Brand.graphite}>
            {label}
          </HText>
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
      <Rings />
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 22, paddingBottom: 28, gap: 26 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {/* Langue */}
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, paddingTop: 8 }}>
              {SUPPORTED_LANGUAGES.map((code) => {
                const selected = code === language;
                return (
                  <Pressable key={code} onPress={() => changeLanguage(code)} accessibilityRole="button" accessibilityState={{ selected }}>
                    <View style={{ borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7, borderWidth: 1, borderColor: selected ? Brand.orangeLight : 'rgba(255,255,255,0.22)', backgroundColor: selected ? Brand.orangeLight : 'transparent' }}>
                      <HText weight="semibold" size={13} color={Brand.white}>
                        {t(`common.${LANGUAGE_LABEL_KEY[code]}`)}
                      </HText>
                    </View>
                  </Pressable>
                );
              })}
            </View>

            {/* Marque et accroche */}
            <View style={{ gap: 18, paddingTop: 6 }}>
              <Logo tone="light" size={64} />
              <View style={{ gap: 6 }}>
                <HText font="display" weight="bold" size={28} color={Brand.white} accessibilityRole="header" style={{ lineHeight: 36 }}>
                  {t('auth.heroTitle')}
                </HText>
                <HText size={15} color={Brand.mutedOnDark}>
                  {t('auth.subtitle')}
                </HText>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {FEATURES.map((feature) => (
                  <View key={feature.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: 'rgba(255,255,255,0.08)' }}>
                    <Ionicons name={feature.icon} size={14} color={Brand.orangeLight} />
                    <HText weight="medium" size={12} color={Brand.white}>
                      {t(`auth.features.${feature.key}`)}
                    </HText>
                  </View>
                ))}
              </View>
            </View>

            {/* Carte de connexion */}
            <View style={{ borderRadius: 28, backgroundColor: Brand.white, padding: 20, gap: 16 }}>
              <HText font="display" weight="bold" size={20}>
                {t('auth.title')}
              </HText>

              <LoginInput
                label={t('auth.email')}
                value={email}
                onChangeText={setEmail}
                icon="mail-outline"
                placeholder={t('auth.emailPlaceholder')}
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
                <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderRadius: 16, borderWidth: 1, borderColor: Brand.orangeLight, backgroundColor: ORANGE_SOFT, paddingHorizontal: 14, paddingVertical: 12 }}>
                  <Ionicons name="alert-circle-outline" size={18} color={ORANGE_TEXT} style={{ marginTop: 1 }} />
                  <HText size={13} color={ORANGE_TEXT} style={{ flex: 1 }}>
                    {error}
                  </HText>
                </View>
              ) : null}

              <PillButton label={isSubmitting ? t('auth.signingIn') : t('auth.signIn')} onPress={() => void handleSubmit()} disabled={!email || !password} busy={isSubmitting} variant="primary" />

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1, height: 1, backgroundColor: Palette.border }} />
                <HText size={12} color={Palette.textSecondary}>
                  {t('auth.noAccount')}
                </HText>
                <View style={{ flex: 1, height: 1, backgroundColor: Palette.border }} />
              </View>

              <PillButton label={t('auth.signUpTitle')} onPress={() => router.push('/signup')} variant="outline" />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}
