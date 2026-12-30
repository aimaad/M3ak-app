import { Ionicons } from '@expo/vector-icons';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Dimensions, Image, Keyboard, type LayoutChangeEvent, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Ellipse, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Brand, homeTextFont } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '@/i18n';
import { useLanguage } from '@/i18n/use-language';
import { safeBack } from '@/lib/navigation';

/**
 * Composants communs aux écrans d'accès (connexion, mot de passe oublié) : fond graphite, voiture de l'app qui sort de
 * l'ombre, en-tête fixe (gauche libre + langue), formulaire ancré en bas sans déplacement au clavier, champs et bouton.
 */

const LANGUAGE_LABEL_KEY: Record<SupportedLanguage, 'french' | 'arabic'> = { fr: 'french', ar: 'arabic' };

/** La photo de voiture utilisée partout dans l'app (voiture par défaut) : on ne la remplace pas. */
const CAR = require('../../../assets/images/voiture-par-defaut.png');
/** Rapport largeur / hauteur de cette photo (1200 × 750). */
export const CAR_RATIO = 750 / 1200;

export const BG = Brand.graphite; // #202527
/** Teinte un peu plus sombre vers laquelle le fond descend en bas de page (même famille que le graphite). */
const BG_DEEP = '#161A1C';
export const MUTED = '#9AA2A5';
export const PLACEHOLDER = '#7B8386'; // nettement plus terne que le texte saisi (blanc, un cran plus gras)
/** Fond opaque (le graphite éclairci de 5 %) : si le champ passe devant la voiture au clavier, le texte et le placeholder restent lisibles. */
export const FIELD_FILL = '#2B3032';
export const FIELD_STROKE = 'rgba(255,255,255,0.10)';
export const ICON_SIZE = 20;
/** Message d'erreur sur fond sombre : orange clair, jamais de rouge. */
export const ERROR_TEXT = '#F4A57E';
/** Le fond reste uni jusqu'à cette hauteur (part de l'écran), puis s'assombrit jusqu'en bas. */
const BG_DARKEN_FROM = 0.42;
/** Dans la photo : la voiture occupe verticalement de ~11 % à ~63 % ; son centre horizontal est à ~48 % (≈ 6 px de décalage). */
export const CAR_VISUAL_TOP = 0.113;
export const CAR_VISUAL_BOTTOM = 0.627;
export const CAR_CENTER_SHIFT = 0.0167;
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
export function Backdrop({ width, height }: { width: number; height: number }) {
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
export function CarScene({ width, height, top, screenHeight }: { width: number; height: number; top: number; screenHeight: number }) {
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

/** Bouton principal : orange de la marque, léger dégradé vers l'orange clair (dessiné en SVG, aucune dépendance de plus). */
export function AuthButton({ label, onPress, disabled, busy, rtl }: { label: string; onPress: () => void; disabled?: boolean; busy?: boolean; rtl: boolean }) {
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


/** Sélecteur de langue compact (FR / العربية) : le sens de lecture bascule tout de suite via le `direction` de l'écran. */
export function LanguagePill() {
  const { language, changeLanguage, t } = useLanguage();
  return (
    <View style={{ flexDirection: 'row', borderRadius: 999, padding: 2, backgroundColor: 'rgba(255,255,255,0.06)' }}>
      {SUPPORTED_LANGUAGES.map((code) => {
        const selected = code === language;
        return (
          <Pressable
            key={code}
            onPress={() => {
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
  );
}

type FieldRegistry = { fieldProps: (key: string) => { onLayout: (event: LayoutChangeEvent) => void; onFocusField: () => void } };
const ShellContext = createContext<FieldRegistry | null>(null);

type InputProps = {
  /** Identifiant du champ dans l'écran : sert à calculer le défilement minimal au clavier. */
  fieldKey: string;
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  icon: keyof typeof Ionicons.glyphMap;
  testID?: string;
  invalid?: boolean;
  /** Message sous le champ (validation) : orange doux. */
  fieldError?: string;
  secure?: boolean;
  reveal?: { shown: boolean; onToggle: () => void; showLabel: string; hideLabel: string };
  keyboardType?: 'email-address' | 'default' | 'number-pad' | 'phone-pad';
  autoComplete?: 'email' | 'password' | 'new-password' | 'one-time-code' | 'given-name' | 'family-name';
  autoCapitalize?: 'none' | 'words' | 'characters';
  returnKeyType?: 'next' | 'go' | 'done';
  onSubmitEditing?: () => void;
  inputRef?: React.RefObject<React.ComponentRef<typeof TextInput> | null>;
  placeholder?: string;
  maxLength?: number;
};

/** Champ un peu plus clair que le fond, contour fin ; contour orange au focus et en cas d'erreur. */
export function AuthInput({ fieldKey, label, value, onChangeText, icon, testID, invalid, fieldError, secure, reveal, keyboardType = 'default', autoComplete, autoCapitalize = 'none', returnKeyType, onSubmitEditing, inputRef, placeholder, maxLength }: InputProps) {
  const shell = useContext(ShellContext);
  const { language } = useLanguage();
  // Texte saisi (ou prérempli) : blanc ; l'exemple (placeholder) : gris terne. On les distingue au premier coup d'œil.
  // Police constante : la changer pendant la frappe peut perturber le champ actif sur téléphone.
  const fontFamily = homeTextFont(language, 'medium');
  const [focused, setFocused] = useState(false);
  const registry = shell?.fieldProps(fieldKey);
  // Numéro, e-mail, code : toujours écrits de gauche à droite (en arabe aussi) pour que les chiffres gardent leur ordre ; seul l'alignement suit la langue.
  const latin = keyboardType !== 'default' || autoCapitalize === 'characters';
  const accent = focused || invalid || !!fieldError;
  return (
    <View onLayout={registry?.onLayout}>
      <View style={{ flexDirection: 'row', alignItems: 'center', height: 56, borderRadius: 14, backgroundColor: FIELD_FILL, borderWidth: 1, borderColor: accent ? Brand.orangeLight : FIELD_STROKE, paddingHorizontal: 16, gap: 12 }}>
        <Ionicons name={icon} size={ICON_SIZE} color={focused ? Brand.orangeLight : MUTED} />
        <TextInput
          ref={inputRef}
          testID={testID}
          accessibilityLabel={label}
          placeholder={placeholder ?? label}
          placeholderTextColor={PLACEHOLDER}
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={secure && !reveal?.shown}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          autoComplete={autoComplete}
          keyboardType={keyboardType}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          maxLength={maxLength}
          onFocus={() => {
            setFocused(true);
            registry?.onFocusField();
          }}
          onBlur={() => setFocused(false)}
          selectionColor={Brand.orangeLight}
          textAlign={language === 'ar' ? 'right' : 'left'}
          style={{ flex: 1, fontSize: 16, fontFamily, color: Brand.white, paddingVertical: 0, height: '100%', writingDirection: language === 'ar' && !latin ? 'rtl' : 'ltr' }}
        />
        {reveal ? (
          <Pressable onPress={reveal.onToggle} hitSlop={12} accessibilityRole="button" accessibilityLabel={reveal.shown ? reveal.hideLabel : reveal.showLabel}>
            <Ionicons name={reveal.shown ? 'eye-outline' : 'eye-off-outline'} size={ICON_SIZE} color={MUTED} />
          </Pressable>
        ) : null}
      </View>
      {fieldError ? (
        <HText size={12} color={ERROR_TEXT} style={{ marginTop: 6, marginHorizontal: 4 }}>
          {fieldError}
        </HText>
      ) : null}
    </View>
  );
}

/** Message sous les champs : erreur (orange doux, jamais de rouge) ou information. L'emplacement est réservé : rien ne bouge quand il apparaît. */
export function AuthNotice({ message, tone = 'error' }: { message: string | null; tone?: 'error' | 'info' }) {
  return (
    <View style={{ minHeight: 48, marginTop: 12, justifyContent: 'center' }}>
      {message ? (
        <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, borderWidth: 1, borderColor: tone === 'error' ? 'rgba(236,122,69,0.45)' : 'rgba(255,255,255,0.14)', backgroundColor: tone === 'error' ? 'rgba(236,122,69,0.12)' : 'rgba(255,255,255,0.05)', paddingHorizontal: 12, paddingVertical: 10 }}>
          <Ionicons name={tone === 'error' ? 'alert-circle-outline' : 'checkmark-circle-outline'} size={ICON_SIZE} color={tone === 'error' ? ERROR_TEXT : Brand.orangeLight} />
          <HText weight="medium" size={13} color={tone === 'error' ? ERROR_TEXT : '#D5D9DA'} style={{ flex: 1 }}>
            {message}
          </HText>
        </View>
      ) : null}
    </View>
  );
}

/** Bouton « retour » de l'écran sombre : rond discret, flèche blanche qui se retourne en arabe. */
export function AuthBackButton() {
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

/** Titre de l'écran (et une phrase d'aide facultative, courte). */
export function AuthTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={{ marginBottom: 20, gap: 6 }}>
      <HText font="display" weight="semibold" size={24} color={Brand.white} accessibilityRole="header">
        {title}
      </HText>
      {subtitle ? (
        <HText size={13} color={MUTED} style={{ lineHeight: 19 }}>
          {subtitle}
        </HText>
      ) : null}
    </View>
  );
}

/** Lien discret sous le bouton principal : texte neutre + partie orange. */
export function AuthLink({ onPress, prefix, link }: { onPress: () => void; prefix?: string; link: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" style={{ alignSelf: 'center', paddingVertical: 8, marginTop: 10 }}>
      <HText size={14} color={MUTED} style={{ textAlign: 'center' }}>
        {prefix ? `${prefix} ` : ''}
        <HText weight="semibold" size={14} color={Brand.orangeLight}>
          {link}
        </HText>
      </HText>
    </Pressable>
  );
}

/**
 * Page d'accès : fond, voiture et en-tête FIXES (jamais déplacés par le clavier), formulaire ancré en bas. Pas de
 * KeyboardAvoidingView : la page garde sa hauteur de référence ; seul un défilement minimal révèle le champ actif, avec une
 * limite haute. Si le formulaire est plus haut que l'écran (petit téléphone), la page défile normalement.
 */
export function AuthShell({ left, children }: { left: ReactNode; children: ReactNode }) {
  const { language } = useLanguage();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Hauteur de référence figée au premier affichage : l'ouverture du clavier ne doit rien redimensionner ni déplacer.
  const [baseHeight] = useState(() => Dimensions.get('window').height);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [formTop, setFormTop] = useState<number | null>(null);
  const [overflow, setOverflow] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const keyboardHeight = useRef(0);
  const focusedField = useRef<string | null>(null);
  const fieldBottom = useRef<Record<string, number>>({});
  const formY = useRef(0);
  const contentHeight = useRef(0);
  const rtl = language === 'ar';
  const headerBottom = insets.top + 10 + 54;

  /** Défilement dû à un formulaire plus haut que l'écran (sans clavier). */
  function overflowScroll(): number {
    return Math.max(0, contentHeight.current - baseHeight);
  }

  /** Défilement minimal : seulement ce qu'il faut pour que le champ actif reste au-dessus du clavier. */
  function revealFocusedField() {
    const field = focusedField.current;
    if (!field || keyboardHeight.current === 0) return;
    const bottom = formY.current + (fieldBottom.current[field] ?? 0);
    const target = Math.max(0, bottom + KEYBOARD_GAP - (baseHeight - keyboardHeight.current));
    scrollRef.current?.scrollTo({ y: Math.min(target, maxScroll()), animated: true });
  }

  /** Limite haute du défilement : le dernier champ au-dessus du clavier, plus un peu de marge (ou la hauteur en trop). */
  function maxScroll(): number {
    if (keyboardHeight.current === 0) return overflowScroll();
    const lastBottom = Math.max(0, ...Object.values(fieldBottom.current));
    const bottom = formY.current + lastBottom;
    const keyboardLimit = Math.min(KEYBOARD_ROOM, Math.max(0, bottom + KEYBOARD_GAP + EXTRA_SCROLL - (baseHeight - keyboardHeight.current)));
    return Math.max(keyboardLimit, overflowScroll());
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

  const registry: FieldRegistry = {
    fieldProps: (key) => ({
      onLayout: (event) => {
        fieldBottom.current[key] = event.nativeEvent.layout.y + event.nativeEvent.layout.height;
      },
      onFocusField: () => {
        focusedField.current = key;
        revealFocusedField();
      },
    }),
  };

  // Voiture : centrée sur la silhouette, posée juste au-dessus du formulaire ; réduite (ou masquée) s'il n'y a pas assez de place.
  const spaceAbove = (formTop ?? baseHeight * 0.5) - 8 - headerBottom;
  const idealWidth = Math.min(baseHeight < 740 ? width * 0.84 : width * 0.93, 520);
  const fitWidth = (spaceAbove + 0) / (CAR_VISUAL_BOTTOM - CAR_VISUAL_TOP) / CAR_RATIO;
  const carWidth = Math.min(idealWidth, fitWidth);
  const carVisible = formTop !== null && carWidth >= width * 0.5;
  const carHeight = carWidth * CAR_RATIO;
  const carTop = (formTop ?? baseHeight * 0.5) - 8 - carHeight * CAR_VISUAL_BOTTOM;
  const carLeft = (width - carWidth) / 2 + carWidth * CAR_CENTER_SHIFT;

  return (
    // `direction` suit la langue choisie tout de suite : le sens de lecture (en-tête, flèches, champs) bascule sans redémarrer l'app.
    <View style={{ flex: 1, backgroundColor: BG, direction: rtl ? 'rtl' : 'ltr' }}>
      <Backdrop width={width} height={baseHeight} />

      {carVisible ? (
        <View style={{ position: 'absolute', top: carTop, left: carLeft }} pointerEvents="none">
          <CarScene width={carWidth} height={carHeight} top={carTop} screenHeight={baseHeight} />
        </View>
      ) : null}

      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        bounces={false}
        overScrollMode="never"
        scrollEnabled={keyboardOpen || overflow}
        onScrollEndDrag={(event) => clampScroll(event.nativeEvent.contentOffset.y)}
        onMomentumScrollEnd={(event) => clampScroll(event.nativeEvent.contentOffset.y)}
      >
        <View
          onLayout={(event) => {
            contentHeight.current = event.nativeEvent.layout.height;
            setOverflow(event.nativeEvent.layout.height > baseHeight + 1);
          }}
          style={{ minHeight: baseHeight, justifyContent: 'flex-end', paddingTop: headerBottom + 6, paddingHorizontal: 24, paddingBottom: insets.bottom + 18 }}
        >
          {/* Toucher le fond (au-dessus ou autour du formulaire) ferme le clavier : le clavier numérique n'a pas de touche « Terminé ». */}
          <Pressable style={StyleSheet.absoluteFill} onPress={Keyboard.dismiss} accessible={false} />
          <View
            onLayout={(event) => {
              formY.current = event.nativeEvent.layout.y;
              setFormTop(event.nativeEvent.layout.y);
            }}
          >
            <ShellContext.Provider value={registry}>{children}</ShellContext.Provider>
          </View>
        </View>
        {/* Réserve sous le formulaire : permet le défilement quand le clavier est ouvert, invisible sinon */}
        <View style={{ height: KEYBOARD_ROOM }} />
      </ScrollView>

      {/* En-tête fixe, au-dessus de tout : il ne bouge jamais (ni clavier, ni focus) */}
      <View style={{ position: 'absolute', top: insets.top + 10, start: 24, end: 24, height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {left}
        <LanguagePill />
      </View>
    </View>
  );
}


