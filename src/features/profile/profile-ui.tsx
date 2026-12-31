import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';

import { Avatar } from '@/components/avatar';
import { BackButton } from '@/components/back-button';
import { NextChevron } from '@/components/next-chevron';
import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

const INK = '#212528';

export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={{ direction: 'ltr', flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 14 }}>
      <BackButton />
      <View style={{ flex: 1, minWidth: 0 }}>
        <HText font="display" weight="bold" size={26} color={Brand.graphite} numberOfLines={1}>{title}</HText>
        {subtitle ? <HText size={13} color={Palette.textSecondary}>{subtitle}</HText> : null}
      </View>
    </View>
  );
}

/** Carte sombre : photo (touche pour la changer), nom, rôle, filiale et date d'arrivée. */
export function ProfileHero({ photoPath, initials, name, role, branch, since, busy, onChangePhoto }: {
  photoPath: string | null | undefined; initials: string; name: string; role: string; branch: string | null; since: string; busy: boolean; onChangePhoto: () => void;
}) {
  const { t } = useLanguage();
  return (
    <View style={{ marginHorizontal: 20, borderRadius: 30, backgroundColor: INK, padding: 20, alignItems: 'center', gap: 12 }}>
      <Pressable onPress={onChangePhoto} accessibilityRole="button" accessibilityLabel={t('profil.changePhoto')} style={{ width: 104, height: 104, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={104} height={104} style={{ position: 'absolute' }}>
          <Defs><LinearGradient id="pring" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#F9A777" /><Stop offset="1" stopColor="#CA531D" /></LinearGradient></Defs>
          <Circle cx={52} cy={52} r={49} stroke="url(#pring)" strokeWidth={3.5} fill="none" />
        </Svg>
        <Avatar path={photoPath} size={88} initials={initials} />
        <View style={{ position: 'absolute', right: 2, bottom: 2, width: 34, height: 34, borderRadius: 17, backgroundColor: '#CA531D', borderWidth: 3, borderColor: INK, alignItems: 'center', justifyContent: 'center' }}>
          {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="camera" size={15} color="#FFFFFF" />}
        </View>
      </Pressable>
      <HText font="display" weight="bold" size={24} color={Brand.white} style={{ textAlign: 'center' }} numberOfLines={2}>{name}</HText>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
        <View style={{ borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: '#CA531D' }}><HText weight="bold" size={12} color={Brand.white}>{role}</HText></View>
        {branch ? <View style={{ borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: 'rgba(255,255,255,0.12)' }}><HText size={12} color="rgba(255,255,255,0.85)">{branch}</HText></View> : null}
      </View>
      <HText size={12} color="rgba(255,255,255,0.6)">{t('profil.since', { date: since })}</HText>
    </View>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 10, paddingHorizontal: 20 }}>
      <HText font="display" weight="bold" size={19} color={Brand.graphite} style={{ paddingHorizontal: 4 }}>{title}</HText>
      {children}
    </View>
  );
}

export function Card({ children, gap = 14 }: { children: ReactNode; gap?: number }) {
  return <View style={{ borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, padding: 16, gap }}>{children}</View>;
}

/** Bouton plein noir (action principale) avec coche orange. */
export function BlackButton({ label, onPress, disabled, loading, icon = 'checkmark-circle' }: { label: string; onPress: () => void; disabled?: boolean; loading?: boolean; icon?: keyof typeof Ionicons.glyphMap }) {
  return (
    <Pressable onPress={onPress} disabled={disabled || loading} accessibilityRole="button" style={{ minHeight: 54, borderRadius: 27, backgroundColor: INK, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: disabled || loading ? 0.5 : 1 }}>
      {loading ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name={icon} size={18} color="#EC7A45" />}
      <HText weight="bold" size={15} color={Brand.white}>{label}</HText>
    </Pressable>
  );
}

/** Ligne qui s'ouvre (mot de passe) ou qui mène à un autre écran. */
export function ActionRow({ icon, label, hint, onPress, open }: { icon: keyof typeof Ionicons.glyphMap; label: string; hint?: string; onPress: () => void; open?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 }}>
      <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: '#F0F0EE', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={20} color={Palette.textSecondary} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <HText weight="bold" size={15} color={Brand.graphite}>{label}</HText>
        {hint ? <HText size={12} color={Palette.textSecondary}>{hint}</HText> : null}
      </View>
      <NextChevron state={open ? 'up' : 'forward'} size={18} color={Palette.textMuted} />
    </Pressable>
  );
}
