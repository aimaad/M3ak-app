import { Ionicons } from '@expo/vector-icons';
import { Redirect, router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Ellipse, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { BibipSymbol } from '@/components/logo';
import { BRAND_FONT, Brand } from '@/constants/theme';
import { signInWithEmail } from '@/features/auth/api';
import { useSession } from '@/features/auth/session-context';
import { HText } from '@/features/dashboard/home-ui';
import { friendlyErrorKey } from '@/lib/user-errors';
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '@/i18n';
import { useLanguage } from '@/i18n/use-language';

const LANGUAGE_LABEL_KEY: Record<SupportedLanguage, 'french' | 'arabic'> = { fr: 'french', ar: 'arabic' };

/** La photo de voiture utilisée partout dans l'app (voiture par défaut). */
const CAR = require('../../assets/images/voiture-par-defaut.png');

type TextInputHandle = React.ComponentRef<typeof TextInput>;

const BG_TOP = '#1B2023';
const BG_BOTTOM = '#0E1113';
const FIELD_FILL = 'rgba(255,255,255,0.06)';
const FIELD_STROKE = 'rgba(255,255,255,0.12)';
const MUTED = '#9AA2A5';
const ORANGE_TEXT = '#EC7A45';
const ERROR_TEXT = '#F4A57E';

/** Fond de l'écran : dégradé graphite, grande forme orange en haut à gauche, lueur orange sous les phares. Aucune ombre. */
function Backdrop({ width, height }: { width: number; height: number }) {
  return (
    <Svg width={width} height={height} style={{ position: 'absolute', top: 0, start: 0 }} pointerEvents="none">
      <Defs>
        <LinearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={BG_TOP} />
          <Stop offset="1" stopColor={BG_BOTTOM} />
        </LinearGradient>
        <LinearGradient id="swoosh" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#E8671F" />
          <Stop offset="1" stopColor="#B8481A" />
        </LinearGradient>
        <RadialGradient id="glow" cx="0.5" cy="0.5" rx="0.5" ry="0.5">
          <Stop offset="0" stopColor="#EC7A45" stopOpacity="0.55" />
          <Stop offset="1" stopColor="#EC7A45" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={width} height={height} fill="url(#bg)" />
      <Path d={`M0 0 H${width * 0.21} C${width * 0.12} ${height * 0.075}, ${width * 0.03} ${height * 0.17}, 0 ${height * 0.265} Z`} fill="url(#swoosh)" />
      <Ellipse cx={width * 0.82} cy={height * 0.405} rx={width * 0.34} ry={height * 0.03} fill="url(#glow)" />
    </Svg>
  );
}

/** Fondu de la photo vers le fond : la voiture sort de l'ombre, sans bord visible. */
function CarFades({ width, height }: { width: number; height: number }) {
  return (
    <Svg width={width} height={height} style={{ position: 'absolute', top: 0, start: 0 }} pointerEvents="none">
      <Defs>
        <LinearGradient id="fadeLeft" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={BG_TOP} stopOpacity="1" />
          <Stop offset="0.55" stopColor={BG_TOP} stopOpacity="0" />
        </LinearGradient>
        <LinearGradient id="fadeBottom" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0.55" stopColor="#14181A" stopOpacity="0" />
          <Stop offset="1" stopColor="#14181A" stopOpacity="1" />
        </LinearGradient>
        <LinearGradient id="fadeTop" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#1A1F22" stopOpacity="1" />
          <Stop offset="0.3" stopColor="#1A1F22" stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={width} height={height} fill="url(#fadeLeft)" />
      <Rect x={0} y={0} width={width} height={height} fill="url(#fadeBottom)" />
      <Rect x={0} y={0} width={width} height={height} fill="url(#fadeTop)" />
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

/** Champ sombre : icône, texte (le libellé sert de texte d'aide), et pour le mot de passe un œil pour l'afficher ou le masquer. */
function LoginInput({ label, value, onChangeText, icon, testID, secure, reveal, keyboardType = 'default', autoComplete, returnKeyType, onSubmitEditing, inputRef }: InputProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 60, borderRadius: 20, backgroundColor: FIELD_FILL, borderWidth: 1.2, borderColor: focused ? Brand.orangeLight : FIELD_STROKE, paddingHorizontal: 16, gap: 12 }}>
      <Ionicons name={icon} size={21} color={focused ? Brand.orangeLight : MUTED} />
      <TextInput
        ref={inputRef}
        testID={testID}
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor={MUTED}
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
        style={{ flex: 1, fontSize: 16, color: Brand.white, paddingVertical: 14 }}
      />
      {reveal ? (
        <Pressable onPress={reveal.onToggle} hitSlop={10} accessibilityRole="button" accessibilityLabel={reveal.shown ? reveal.hideLabel : reveal.showLabel}>
          <Ionicons name={reveal.shown ? 'eye-outline' : 'eye-off-outline'} size={22} color={MUTED} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Bouton orange dégradé avec flèche (le dégradé est dessiné en SVG : pas de dépendance en plus). */
function LoginButton({ label, onPress, disabled, busy, rtl }: { label: string; onPress: () => void; disabled?: boolean; busy?: boolean; rtl: boolean }) {
  const [pressed, setPressed] = useState(false);
  return (
    <Pressable onPress={onPress} onPressIn={() => setPressed(true)} onPressOut={() => setPressed(false)} disabled={disabled || busy} accessibilityRole="button" accessibilityState={{ disabled: !!disabled, busy: !!busy }}>
      <View style={{ minHeight: 62, borderRadius: 22, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : pressed ? 0.9 : 1 }}>
        <Svg style={{ position: 'absolute', top: 0, start: 0, end: 0, bottom: 0 }} width="100%" height="100%" preserveAspectRatio="none" pointerEvents="none">
          <Defs>
            <LinearGradient id="cta" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#F47C36" />
              <Stop offset="1" stopColor="#D4561B" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#cta)" />
        </Svg>
        {busy ? (
          <ActivityIndicator color={Brand.white} />
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <HText weight="bold" size={18} color={Brand.white}>
              {label}
            </HText>
            <Ionicons name={rtl ? 'arrow-back' : 'arrow-forward'} size={22} color={Brand.white} />
          </View>
        )}
      </View>
    </Pressable>
  );
}

/**
 * Connexion : fond graphite avec la voiture de l'app qui sort de l'ombre, grande forme orange en haut à gauche, logo,
 * accroche, puis carte vitrée sombre avec les deux champs. Rien en rouge : l'erreur est en orange doux.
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
  const passwordRef = useRef<TextInputHandle>(null);
  const rtl = language === 'ar';
  const compact = height < 800;
  const symbol = compact ? 64 : 92;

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

  // La voiture : à droite, coupée par le bord de l'écran, derrière l'accroche.
  const carWidth = width * 0.95;
  const carHeight = carWidth * 0.625;
  const carTop = height * 0.06;

  return (
    <View style={{ flex: 1, backgroundColor: BG_BOTTOM }}>
      <Backdrop width={width} height={height} />
      <Image source={CAR} resizeMode="cover" style={{ position: 'absolute', top: carTop, right: -width * 0.32, width: carWidth, height: carHeight, opacity: 0.95 }} accessibilityIgnoresInvertColors />
      <View style={{ position: 'absolute', top: carTop, right: -width * 0.32, width: carWidth, height: carHeight }} pointerEvents="none">
        <CarFades width={carWidth} height={carHeight} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 10, paddingHorizontal: 22 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} bounces={false}>
          {/* Marque et accroche */}
          <View style={{ alignItems: 'center', paddingTop: compact ? 4 : 14, gap: compact ? 8 : 14 }}>
            <BibipSymbol size={symbol} tone="light" />
            <Text allowFontScaling={false} style={{ color: Brand.white, fontSize: Math.round(symbol * 0.72), lineHeight: Math.round(symbol * 0.86), fontFamily: BRAND_FONT, letterSpacing: -0.6, marginTop: -symbol * 0.12 }}>
              bibip
            </Text>
            <HText font="display" weight="semibold" size={compact ? 17 : 21} color={Brand.white} style={{ textAlign: 'center', lineHeight: compact ? 24 : 29, paddingTop: 4 }} accessibilityRole="header">
              {t('auth.taglineStart')}{' '}
              <HText font="display" weight="semibold" size={compact ? 17 : 21} color={Brand.orangeLight}>
                {t('auth.taglineEnd')}
              </HText>
            </HText>
          </View>

          <View style={{ flex: 1, minHeight: compact ? 8 : 24 }} />

          {/* Carte de connexion : vitre sombre */}
          <View style={{ borderRadius: 32, backgroundColor: 'rgba(26,31,34,0.88)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', padding: 22, gap: 14 }}>
            <View style={{ gap: 4 }}>
              <HText font="display" weight="bold" size={compact ? 24 : 30} color={Brand.white}>
                {t('auth.title')}
              </HText>
              <HText size={15} color={MUTED}>
                {t('auth.loginSubtitle')}
              </HText>
            </View>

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
              <HText weight="semibold" size={14} color={ORANGE_TEXT}>
                {t('auth.forgot.link')}
              </HText>
            </Pressable>

            {error ? (
              <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(236,122,69,0.55)', backgroundColor: 'rgba(236,122,69,0.12)', paddingHorizontal: 14, paddingVertical: 10 }}>
                <Ionicons name="alert-circle-outline" size={18} color={ERROR_TEXT} style={{ marginTop: 1 }} />
                <HText size={13} color={ERROR_TEXT} style={{ flex: 1 }}>
                  {error}
                </HText>
              </View>
            ) : null}

            <LoginButton label={isSubmitting ? t('auth.signingIn') : t('auth.signIn')} onPress={() => void handleSubmit()} disabled={!email || !password} busy={isSubmitting} rtl={rtl} />
          </View>

          {/* Sous la carte : création de compte et langue, discrets */}
          <View style={{ alignItems: 'center', gap: 6, paddingTop: 12 }}>
            <Pressable onPress={() => router.push('/signup')} accessibilityRole="link" style={{ paddingVertical: 4 }}>
              <HText weight="semibold" size={14} color={Brand.white}>
                {t('auth.noAccountHint')}
              </HText>
            </Pressable>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {SUPPORTED_LANGUAGES.map((code) => {
                const selected = code === language;
                return (
                  <Pressable key={code} onPress={() => changeLanguage(code)} accessibilityRole="button" accessibilityState={{ selected }} hitSlop={6}>
                    <View style={{ borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, backgroundColor: selected ? 'rgba(255,255,255,0.14)' : 'transparent' }}>
                      <HText weight="semibold" size={12} color={selected ? Brand.white : MUTED}>
                        {t(`common.${LANGUAGE_LABEL_KEY[code]}`)}
                      </HText>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
