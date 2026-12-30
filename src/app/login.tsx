import { Ionicons } from '@expo/vector-icons';
import { Redirect, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Dimensions, Image, Keyboard, type LayoutChangeEvent, Platform, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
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
/** Teinte un peu plus sombre vers laquelle le fond descend en bas de page (même famille que le graphite). */
const BG_DEEP = '#161A1C';
const MUTED = '#9AA2A5';
const PLACEHOLDER = '#A3AAAD';
const FIELD_FILL = 'rgba(255,255,255,0.05)';
const FIELD_STROKE = 'rgba(255,255,255,0.10)';
const ICON_SIZE = 20;
/** Message d'erreur sur fond sombre : orange clair, jamais de rouge. */
const ERROR_TEXT = '#F4A57E';
/** Le fond reste uni jusqu'à cette hauteur (part de l'écran), puis s'assombrit jusqu'en bas. */
const BG_DARKEN_FROM = 0.42;
/** Dans la photo : la voiture occupe verticalement de ~11 % à ~63 % ; son centre horizontal est à ~48 % (≈ 6 px de décalage). */
const CAR_VISUAL_TOP = 0.113;
const CAR_VISUAL_BOTTOM = 0.627;
const CAR_CENTER_SHIFT = 0.0167;
/** Place réservée sous le formulaire pour que le clavier puisse faire défiler sans que la page « saute ». */
const KEYBOARD_ROOM = 220;
/** Au-delà du champ mot de passe, on autorise juste de quoi voir un peu du bouton : la page ne monte jamais plus haut. */
const EXTRA_SCROLL = 36;
/** Marge visible entre le champ actif et le haut du clavier. */
const KEYBOARD_GAP = 24;

function mixColor(from: string, to: string, ratio: number): string {
  const channel = (hex: string, index: number) => parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16);
  const part = (index: number) => Math.round(channel(from, index) + (channel(to, index) - channel(from, index)) * Math.min(1, Math.max(0, ratio)));
  return `rgb(${part(0)},${part(1)},${part(2)})`;
}

/** Couleur du fond à une hauteur donnée (part de l'écran) : sert aussi aux fondus de la photo, pour qu'aucun bord ne se voie. */
function backgroundAt(fraction: number): string {
  return mixColor(BG, BG_DEEP, (fraction - BG_DARKEN_FROM) / (1 - BG_DARKEN_FROM));
}

/** Fond de page : graphite uni, qui s'assombrit très légèrement vers le bas. */
function Backdrop({ width, height }: { width: number; height: number }) {
  return (
    <Svg width={width} height={height} style={{ position: 'absolute', top: 0, start: 0 }} pointerEvents="none">
      <Defs>
        <LinearGradient id="page" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={BG} />
          <Stop offset={BG_DARKEN_FROM} stopColor={BG} />
          <Stop offset="1" stopColor={BG_DEEP} />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={width} height={height} fill="url(#page)" />
    </Svg>
  );
}

/**
 * Photo de la voiture et son habillage : des fondus vers la couleur exacte du fond à cet endroit (côtés, haut, bas) pour
 * qu'aucun bord de l'image ne se voie, et une lueur orange très discrète sous les phares. Aucune ombre.
 */
function CarScene({ width, height, top, screenHeight }: { width: number; height: number; top: number; screenHeight: number }) {
  const topColor = backgroundAt(top / screenHeight);
  const bottomColor = backgroundAt((top + height) / screenHeight);
  const sideColor = backgroundAt((top + height * 0.4) / screenHeight);
  return (
    <View style={{ width, height }} pointerEvents="none">
      <Image source={CAR} resizeMode="cover" style={{ width, height }} accessibilityIgnoresInvertColors />
      <Svg width={width} height={height} style={{ position: 'absolute', top: 0, start: 0 }}>
        <Defs>
          <LinearGradient id="fadeSides" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={sideColor} stopOpacity="1" />
            <Stop offset="0.14" stopColor={sideColor} stopOpacity="0" />
            <Stop offset="0.86" stopColor={sideColor} stopOpacity="0" />
            <Stop offset="1" stopColor={sideColor} stopOpacity="1" />
          </LinearGradient>
          <LinearGradient id="fadeTop" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={topColor} stopOpacity="1" />
            <Stop offset="0.14" stopColor={topColor} stopOpacity="0" />
          </LinearGradient>
          <LinearGradient id="fadeBottom" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0.6" stopColor={bottomColor} stopOpacity="0" />
            <Stop offset="0.97" stopColor={bottomColor} stopOpacity="1" />
          </LinearGradient>
          <RadialGradient id="ambient" cx="0.5" cy="0.5" rx="0.5" ry="0.5">
            <Stop offset="0" stopColor={Brand.orangeLight} stopOpacity="0.12" />
            <Stop offset="1" stopColor={Brand.orangeLight} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Ellipse cx={width / 2} cy={height * 0.58} rx={width * 0.46} ry={height * 0.26} fill="url(#ambient)" />
        <Rect x={0} y={0} width={width} height={height} fill="url(#fadeSides)" />
        <Rect x={0} y={0} width={width} height={height} fill="url(#fadeTop)" />
        <Rect x={0} y={0} width={width} height={height} fill="url(#fadeBottom)" />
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
  onLayout?: (event: LayoutChangeEvent) => void;
  onFocusField?: () => void;
};

/** Champ un peu plus clair que le fond, contour fin ; contour orange au focus et quand la connexion a échoué. */
function LoginInput({ label, value, onChangeText, icon, testID, fontFamily, invalid, secure, reveal, keyboardType = 'default', autoComplete, returnKeyType, onSubmitEditing, inputRef, onLayout, onFocusField }: InputProps) {
  const [focused, setFocused] = useState(false);
  const accent = focused || invalid;
  return (
    <View onLayout={onLayout} style={{ flexDirection: 'row', alignItems: 'center', height: 56, borderRadius: 14, backgroundColor: FIELD_FILL, borderWidth: 1, borderColor: accent ? Brand.orangeLight : FIELD_STROKE, paddingHorizontal: 16, gap: 12 }}>
      <Ionicons name={icon} size={ICON_SIZE} color={focused ? Brand.orangeLight : MUTED} />
      <TextInput
        ref={inputRef}
        testID={testID}
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor={PLACEHOLDER}
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={secure && !reveal?.shown}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete={autoComplete}
        keyboardType={keyboardType}
        returnKeyType={returnKeyType}
        onSubmitEditing={onSubmitEditing}
        onFocus={() => {
          setFocused(true);
          onFocusField?.();
        }}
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
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Hauteur de référence figée au premier affichage : l'ouverture du clavier ne doit rien redimensionner ni déplacer.
  const [baseHeight] = useState(() => Dimensions.get('window').height);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [formTop, setFormTop] = useState<number | null>(null);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const keyboardHeight = useRef(0);
  const focusedField = useRef<'email' | 'password' | null>(null);
  const fieldBottom = useRef<{ email: number; password: number }>({ email: 0, password: 0 });
  const formY = useRef(0);
  const rtl = language === 'ar';
  const inputFont = homeTextFont(language, 'regular');
  const compact = baseHeight < 740;

  /** Défilement minimal : seulement ce qu'il faut pour que le champ actif reste au-dessus du clavier. */
  function revealFocusedField() {
    const field = focusedField.current;
    if (!field || keyboardHeight.current === 0) return;
    const bottom = formY.current + fieldBottom.current[field];
    const target = Math.max(0, bottom + KEYBOARD_GAP - (baseHeight - keyboardHeight.current));
    scrollRef.current?.scrollTo({ y: target, animated: true });
  }

  /** Limite haute du défilement : le champ mot de passe au-dessus du clavier, plus un peu de marge. */
  function maxScroll(): number {
    if (keyboardHeight.current === 0) return 0;
    const bottom = formY.current + fieldBottom.current.password;
    return Math.min(KEYBOARD_ROOM, Math.max(0, bottom + KEYBOARD_GAP + EXTRA_SCROLL - (baseHeight - keyboardHeight.current)));
  }

  /** Si le doigt (ou l'élan) a dépassé la limite, la page revient doucement à la limite. */
  function clampScroll(y: number) {
    const limit = maxScroll();
    if (y > limit + 1) scrollRef.current?.scrollTo({ y: limit, animated: true });
  }

  const revealRef = useRef(revealFocusedField);
  useEffect(() => {
    revealRef.current = revealFocusedField;
  });

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (event) => {
      keyboardHeight.current = event.endCoordinates.height;
      setKeyboardOpen(true);
      revealRef.current();
    });
    const hide = Keyboard.addListener(hideEvent, () => {
      keyboardHeight.current = 0;
      setKeyboardOpen(false);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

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

  function focusField(field: 'email' | 'password') {
    focusedField.current = field;
    revealFocusedField();
  }

  // Voiture : zoom réduit (≈ -17 %), centrée sur la silhouette, posée juste au-dessus du formulaire. Elle ne dépend pas du clavier.
  const carWidth = Math.min(width * (compact ? 0.84 : 0.93), 520);
  const carHeight = carWidth * CAR_RATIO;
  const headerBottom = insets.top + 10 + 54;
  const carTopIdeal = (formTop ?? baseHeight * 0.5) - 8 - carHeight * CAR_VISUAL_BOTTOM;
  const carTop = Math.max(carTopIdeal, headerBottom - carHeight * CAR_VISUAL_TOP);
  const carLeft = (width - carWidth) / 2 + carWidth * CAR_CENTER_SHIFT;

  return (
    // `direction` suit la langue choisie tout de suite : le sens de lecture (logo, langue, flèche, champs) bascule sans redémarrer l'app.
    <View style={{ flex: 1, backgroundColor: BG, direction: rtl ? 'rtl' : 'ltr' }}>
      <Backdrop width={width} height={baseHeight} />

      {/* Voiture et en-tête : fixes, ils ne bougent jamais (ni clavier, ni focus) */}
      <View style={{ position: 'absolute', top: carTop, left: carLeft, opacity: formTop === null ? 0 : 1 }} pointerEvents="none">
        <CarScene width={carWidth} height={carHeight} top={carTop} screenHeight={baseHeight} />
      </View>
      <View style={{ position: 'absolute', top: insets.top + 10, start: 24, end: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Logo tone="light" size={54} wordSize={30} />
        <View style={{ flexDirection: 'row', borderRadius: 999, padding: 2, backgroundColor: 'rgba(255,255,255,0.06)' }}>
          {SUPPORTED_LANGUAGES.map((code) => {
            const selected = code === language;
            return (
              <Pressable key={code} onPress={() => {
                  if (!selected) void changeLanguage(code);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                hitSlop={10}
              >
                <View style={{ borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, backgroundColor: selected ? 'rgba(255,255,255,0.13)' : 'transparent' }}>
                  <HText weight="medium" size={11} color={selected ? Brand.white : '#8A9194'}>
                    {t(`common.${LANGUAGE_LABEL_KEY[code]}`)}
                  </HText>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Pas de KeyboardAvoidingView : la page garde sa hauteur de référence, seul un défilement minimal révèle le champ actif */}
      <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} bounces={false} overScrollMode="never" scrollEnabled={keyboardOpen} scrollEventThrottle={16} onScrollEndDrag={(event) => clampScroll(event.nativeEvent.contentOffset.y)} onMomentumScrollEnd={(event) => clampScroll(event.nativeEvent.contentOffset.y)}>
        <View style={{ minHeight: baseHeight, justifyContent: 'flex-end', paddingHorizontal: 24, paddingBottom: insets.bottom + 18 }}>
          <View
            onLayout={(event) => {
              formY.current = event.nativeEvent.layout.y;
              setFormTop(event.nativeEvent.layout.y);
            }}
          >
            <HText font="display" weight="semibold" size={compact ? 22 : 24} color={Brand.white} accessibilityRole="header" style={{ marginBottom: 20 }}>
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
              onLayout={(event) => {
                fieldBottom.current.email = event.nativeEvent.layout.y + event.nativeEvent.layout.height;
              }}
              onFocusField={() => focusField('email')}
              testID="login-email"
            />
            <View style={{ height: 14 }} />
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
              onLayout={(event) => {
                fieldBottom.current.password = event.nativeEvent.layout.y + event.nativeEvent.layout.height;
              }}
              onFocusField={() => focusField('password')}
              testID="login-password"
            />

            {/* Emplacement réservé au message d'erreur : il apparaît sans rien décaler (ni formulaire, ni voiture) */}
            <View style={{ minHeight: 48, marginTop: 12, justifyContent: 'center' }}>
              {error ? (
                <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(236,122,69,0.45)', backgroundColor: 'rgba(236,122,69,0.12)', paddingHorizontal: 12, paddingVertical: 10 }}>
                  <Ionicons name="alert-circle-outline" size={ICON_SIZE} color={ERROR_TEXT} />
                  <HText weight="medium" size={13} color={ERROR_TEXT} style={{ flex: 1 }}>
                    {error}
                  </HText>
                </View>
              ) : null}
            </View>

            <Pressable onPress={() => router.push('/mot-de-passe-oublie')} accessibilityRole="link" hitSlop={8} style={{ alignSelf: 'flex-end', marginTop: 2 }}>
              <HText weight="medium" size={13} color={Brand.orangeLight}>
                {t('auth.forgot.link')}
              </HText>
            </Pressable>

            <View style={{ marginTop: 14 }}>
              <LoginButton label={isSubmitting ? t('auth.signingIn') : t('auth.signIn')} onPress={() => void handleSubmit()} disabled={!email || !password} busy={isSubmitting} rtl={rtl} />
            </View>

            <Pressable onPress={() => router.push('/signup')} accessibilityRole="link" style={{ alignSelf: 'center', paddingVertical: 8, marginTop: 10 }}>
              <HText size={14} color={MUTED} style={{ textAlign: 'center' }}>
                {t('auth.noAccountPrefix')}{' '}
                <HText weight="semibold" size={14} color={Brand.orangeLight}>
                  {t('auth.noAccountLink')}
                </HText>
              </HText>
            </Pressable>
          </View>
        </View>
        {/* Réserve sous le formulaire : permet le défilement quand le clavier est ouvert, invisible sinon */}
        <View style={{ height: KEYBOARD_ROOM }} />
      </ScrollView>
    </View>
  );
}
