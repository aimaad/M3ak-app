import { Ionicons } from '@expo/vector-icons';
import { Redirect, router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Ellipse, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Logo } from '@/components/logo';
import { Brand, homeTextFont } from '@/constants/theme';
import { signInWithEmail } from '@/features/auth/api';
import { useSession } from '@/features/auth/session-context';
import { HText } from '@/features/dashboard/home-ui';
import { friendlyErrorKey } from '@/lib/user-errors';
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '@/i18n';
import { useLanguage } from '@/i18n/use-language';

const LANGUAGE_LABEL_KEY: Record<SupportedLanguage, 'french' | 'arabic'> = { fr: 'french', ar: 'arabic' };

/** La photo de voiture utilisée partout dans l'app (voiture par défaut) : on ne la remplace pas. */
const CAR = require('../../assets/images/voiture-par-defaut.png');
/** Rapport largeur / hauteur de cette photo (1200 × 750). */
const CAR_RATIO = 750 / 1200;

const BG = Brand.graphite; // #202527
const MUTED = '#9AA2A5';
const FIELD_FILL = 'rgba(255,255,255,0.05)';
const FIELD_STROKE = 'rgba(255,255,255,0.10)';
const ICON_SIZE = 20;
/** Message d'erreur sur fond sombre : orange clair, jamais de rouge. */
const ERROR_TEXT = '#F4A57E';

/**
 * Photo de la voiture et son habillage : des fondus vers le fond graphite (côtés, haut, bas) pour qu'aucun bord de
 * l'image ne se voie, et une lueur orange très discrète sous les phares. Aucune ombre.
 */
function CarScene({ width, height }: { width: number; height: number }) {
  return (
    <View style={{ width, height }} pointerEvents="none">
      <Image source={CAR} resizeMode="cover" style={{ width, height }} accessibilityIgnoresInvertColors />
      <Svg width={width} height={height} style={{ position: 'absolute', top: 0, start: 0 }}>
        <Defs>
          <LinearGradient id="fadeSides" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={BG} stopOpacity="1" />
            <Stop offset="0.16" stopColor={BG} stopOpacity="0" />
            <Stop offset="0.84" stopColor={BG} stopOpacity="0" />
            <Stop offset="1" stopColor={BG} stopOpacity="1" />
          </LinearGradient>
          <LinearGradient id="fadeVertical" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={BG} stopOpacity="1" />
            <Stop offset="0.14" stopColor={BG} stopOpacity="0" />
            <Stop offset="0.5" stopColor={BG} stopOpacity="0" />
            <Stop offset="0.94" stopColor={BG} stopOpacity="1" />
          </LinearGradient>
          <RadialGradient id="ambient" cx="0.5" cy="0.5" rx="0.5" ry="0.5">
            <Stop offset="0" stopColor={Brand.orangeLight} stopOpacity="0.2" />
            <Stop offset="1" stopColor={Brand.orangeLight} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Ellipse cx={width / 2} cy={height * 0.6} rx={width * 0.5} ry={height * 0.3} fill="url(#ambient)" />
        <Rect x={0} y={0} width={width} height={height} fill="url(#fadeSides)" />
        <Rect x={0} y={0} width={width} height={height} fill="url(#fadeVertical)" />
      </Svg>
    </View>
  );
}

type InputProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  icon: keyof typeof Ionicons.glyphMap;
  testID: string;
  fontFamily: string;
  invalid?: boolean;
  secure?: boolean;
  reveal?: { shown: boolean; onToggle: () => void; showLabel: string; hideLabel: string };
  keyboardType?: 'email-address' | 'default';
  autoComplete?: 'email' | 'password';
  returnKeyType?: 'next' | 'go';
  onSubmitEditing?: () => void;
  inputRef?: React.RefObject<React.ComponentRef<typeof TextInput> | null>;
};

/** Champ un peu plus clair que le fond, contour fin ; contour orange au focus et quand la connexion a échoué. */
function LoginInput({ label, value, onChangeText, icon, testID, fontFamily, invalid, secure, reveal, keyboardType = 'default', autoComplete, returnKeyType, onSubmitEditing, inputRef }: InputProps) {
  const [focused, setFocused] = useState(false);
  const accent = focused || invalid;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', height: 56, borderRadius: 14, backgroundColor: FIELD_FILL, borderWidth: 1, borderColor: accent ? Brand.orangeLight : FIELD_STROKE, paddingHorizontal: 16, gap: 12 }}>
      <Ionicons name={icon} size={ICON_SIZE} color={focused ? Brand.orangeLight : MUTED} />
      <TextInput
        ref={inputRef}
        testID={testID}
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor="#7E8689"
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
        selectionColor={Brand.orangeLight}
        style={{ flex: 1, fontSize: 16, fontFamily, color: Brand.white, paddingVertical: 0, height: '100%' }}
      />
      {reveal ? (
        <Pressable onPress={reveal.onToggle} hitSlop={12} accessibilityRole="button" accessibilityLabel={reveal.shown ? reveal.hideLabel : reveal.showLabel}>
          <Ionicons name={reveal.shown ? 'eye-outline' : 'eye-off-outline'} size={ICON_SIZE} color={MUTED} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Bouton principal : orange de la marque, léger dégradé vers l'orange clair (dessiné en SVG, aucune dépendance de plus). */
function LoginButton({ label, onPress, disabled, busy, rtl }: { label: string; onPress: () => void; disabled?: boolean; busy?: boolean; rtl: boolean }) {
  const [pressed, setPressed] = useState(false);
  return (
    <Pressable onPress={onPress} onPressIn={() => setPressed(true)} onPressOut={() => setPressed(false)} disabled={disabled || busy} accessibilityRole="button" accessibilityState={{ disabled: !!disabled, busy: !!busy }}>
      <View style={{ height: 56, borderRadius: 14, overflow: 'hidden', justifyContent: 'center', opacity: disabled ? 0.45 : pressed ? 0.88 : 1 }}>
        <Svg style={{ position: 'absolute', top: 0, start: 0, end: 0, bottom: 0 }} width="100%" height="100%" preserveAspectRatio="none" pointerEvents="none">
          <Defs>
            <LinearGradient id="cta" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={Brand.orange} />
              <Stop offset="0.6" stopColor={Brand.orange} />
              <Stop offset="1" stopColor={Brand.orangeLight} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#cta)" />
        </Svg>
        {busy ? (
          <ActivityIndicator color={Brand.white} />
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 }}>
            <HText weight="semibold" size={16} color={Brand.white}>
              {label}
            </HText>
            <View style={{ position: 'absolute', end: 20 }}>
              <Ionicons name={rtl ? 'arrow-back' : 'arrow-forward'} size={18} color={Brand.white} />
            </View>
          </View>
        )}
      </View>
    </Pressable>
  );
}

/**
 * Connexion : fond graphite, la voiture de l'app centrée qui sort de l'ombre, logo discret et langue en haut, puis le
 * formulaire posé directement sur la page (pas de carte). Rien en rouge : l'erreur est en orange doux.
 */
export default function LoginScreen() {
  const { session } = useSession();
  const { language, changeLanguage, t } = useLanguage();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const rtl = language === 'ar';
  const inputFont = homeTextFont(language, 'regular');
  const compact = height < 740;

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

  // Voiture centrée, légèrement plus large que l'écran (les marges de la photo sont sombres) ; un peu plus petite sur les petits écrans.
  const carWidth = Math.min(width * (compact ? 1.0 : 1.12), 560);
  const carHeight = carWidth * CAR_RATIO;
  const carTop = insets.top + (compact ? 38 : 52);

  return (
    <View style={{ flex: 1, backgroundColor: BG }}>
      <View style={{ position: 'absolute', top: carTop, left: (width - carWidth) / 2 }} pointerEvents="none">
        <CarScene width={carWidth} height={carHeight} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 10, paddingBottom: insets.bottom + 18, paddingHorizontal: 24 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} bounces={false}>
          {/* En-tête : logo (≈ 40 % plus petit) à gauche, langue discrète à droite */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Logo tone="light" size={54} wordSize={30} />
            <View style={{ flexDirection: 'row', borderRadius: 999, padding: 2, backgroundColor: 'rgba(255,255,255,0.08)' }}>
              {SUPPORTED_LANGUAGES.map((code) => {
                const selected = code === language;
                return (
                  <Pressable key={code} onPress={() => changeLanguage(code)} accessibilityRole="button" accessibilityState={{ selected }} hitSlop={4}>
                    <View style={{ borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: selected ? 'rgba(255,255,255,0.16)' : 'transparent' }}>
                      <HText weight="semibold" size={12} color={selected ? Brand.white : MUTED}>
                        {t(`common.${LANGUAGE_LABEL_KEY[code]}`)}
                      </HText>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ flex: 1, minHeight: compact ? 24 : 40 }} />

          {/* Formulaire posé directement sur la page */}
          <View style={{ gap: 14 }}>
            <HText font="display" weight="bold" size={compact ? 26 : 30} color={Brand.white} accessibilityRole="header" style={{ marginBottom: 6 }}>
              {t('auth.title')}
            </HText>

            <LoginInput
              label={t('auth.email')}
              value={email}
              onChangeText={setEmail}
              icon="mail-outline"
              fontFamily={inputFont}
              invalid={!!error}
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
              fontFamily={inputFont}
              invalid={!!error}
              secure
              reveal={{ shown: showPassword, onToggle: () => setShowPassword((value) => !value), showLabel: t('auth.showPassword'), hideLabel: t('auth.hidePassword') }}
              autoComplete="password"
              returnKeyType="go"
              onSubmitEditing={() => void handleSubmit()}
              inputRef={passwordRef}
              testID="login-password"
            />

            {error ? (
              <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                <Ionicons name="alert-circle-outline" size={ICON_SIZE - 2} color={ERROR_TEXT} style={{ marginTop: 1 }} />
                <HText size={13} color={ERROR_TEXT} style={{ flex: 1 }}>
                  {error}
                </HText>
              </View>
            ) : null}

            <Pressable onPress={() => router.push('/mot-de-passe-oublie')} accessibilityRole="link" hitSlop={8} style={{ alignSelf: 'flex-end' }}>
              <HText weight="medium" size={13} color={Brand.orangeLight}>
                {t('auth.forgot.link')}
              </HText>
            </Pressable>

            <View style={{ marginTop: 6 }}>
              <LoginButton label={isSubmitting ? t('auth.signingIn') : t('auth.signIn')} onPress={() => void handleSubmit()} disabled={!email || !password} busy={isSubmitting} rtl={rtl} />
            </View>

            <Pressable onPress={() => router.push('/signup')} accessibilityRole="link" style={{ alignSelf: 'center', paddingVertical: 8 }}>
              <HText size={14} color={MUTED} style={{ textAlign: 'center' }}>
                {t('auth.noAccountPrefix')}{' '}
                <HText weight="semibold" size={14} color={Brand.orangeLight}>
                  {t('auth.noAccountLink')}
                </HText>
              </HText>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
