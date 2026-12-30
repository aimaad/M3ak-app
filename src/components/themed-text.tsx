import { Platform, StyleSheet, Text, type StyleProp, type TextProps, type TextStyle } from 'react-native';

import { fontFamilyFor, Fonts, ThemeColor, type FontWeightName, Palette } from '@/constants/theme';
import { useLanguage } from '@/i18n/use-language';
import { useTheme } from '@/hooks/use-theme';
import { normalizeText } from '@/lib/normalize-text';

export type ThemedTextProps = TextProps & {
  type?: 'default' | 'title' | 'small' | 'smallBold' | 'subtitle' | 'link' | 'linkPrimary' | 'code';
  themeColor?: ThemeColor;
};

export function ThemedText({ style, type = 'default', themeColor, children, ...rest }: ThemedTextProps) {
  const theme = useTheme();
  const { language } = useLanguage();
  const weight = WEIGHT_BY_TYPE[type];
  // Règle BIBIP : le texte orange n'est autorisé qu'en gras ou en 16 px et plus (contraste 4,4:1). Les petits textes (14 px
  // courants : liens, libellés) restent en graphite ; la flèche ou l'icône voisine porte l'orange.
  const colorKey: ThemeColor =
    themeColor === 'primary' && !ORANGE_TEXT_TYPES.has(type) ? 'text' : (themeColor ?? 'text');

  const resolved = (StyleSheet.flatten([
    // flexShrink : dans une ligne, un texte long passe à la ligne au lieu de déborder sur son voisin (React Native ne réduit pas par défaut).
    { color: theme[colorKey], flexShrink: 1 },
    weight ? { fontFamily: fontFamilyFor(language, weight) } : null,
    type === 'default' && styles.default,
    type === 'title' && styles.title,
    type === 'small' && styles.small,
    type === 'smallBold' && styles.smallBold,
    type === 'subtitle' && styles.subtitle,
    type === 'link' && styles.link,
    type === 'linkPrimary' && styles.linkPrimary,
    type === 'code' && styles.code,
    style,
  ] as StyleProp<TextStyle>) ?? {}) as TextStyle;
  // Arabe (Cairo) : les lettres et les chiffres débordent d'une hauteur de ligne serrée et sont coupés en haut ou en bas.
  const arabicLineHeight =
    language === 'ar' && typeof resolved.fontSize === 'number' && (resolved.lineHeight ?? 0) < Math.round(resolved.fontSize * ARABIC_LINE_RATIO)
      ? { lineHeight: Math.round(resolved.fontSize * ARABIC_LINE_RATIO) }
      : null;

  return (
    <Text style={[resolved, arabicLineHeight]} {...rest}>
      {normalizeText(children)}
    </Text>
  );
}

/** Hauteur de ligne minimale de l'arabe, en multiple de la taille du texte. */
const ARABIC_LINE_RATIO = 1.75;

/** Types de texte où l'orange est autorisé : gras, ou 16 px et plus. */
const ORANGE_TEXT_TYPES = new Set<NonNullable<ThemedTextProps['type']>>(['smallBold', 'default', 'title', 'subtitle']);

/** Une graisse par type de texte (les polices M3ak n'ont qu'un fichier par graisse). */
const WEIGHT_BY_TYPE: Record<NonNullable<ThemedTextProps['type']>, FontWeightName | null> = {
  default: 'medium',
  small: 'medium',
  smallBold: 'bold',
  title: 'extrabold',
  subtitle: 'bold',
  link: 'medium',
  linkPrimary: 'medium',
  code: null,
};

const styles = StyleSheet.create({
  small: {
    fontSize: 14,
    lineHeight: 20,
  },
  smallBold: {
    fontSize: 14,
    lineHeight: 20,
  },
  default: {
    fontSize: 16,
    lineHeight: 24,
  },
  title: {
    fontSize: 34,
    lineHeight: 42,
  },
  subtitle: {
    fontSize: 28,
    lineHeight: 38,
  },
  link: {
    lineHeight: 30,
    fontSize: 14,
  },
  linkPrimary: {
    lineHeight: 30,
    fontSize: 14,
    color: Palette.textPrimary,
  },
  code: {
    fontFamily: Fonts.mono,
    fontWeight: Platform.select({ android: 700 }) ?? 500,
    fontSize: 12,
  },
});
