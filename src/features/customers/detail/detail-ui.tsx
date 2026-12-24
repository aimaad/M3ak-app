import { Ionicons } from '@expo/vector-icons';
import { Linking, Pressable, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';

import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { MONO } from '@/features/customers/list/list-ui';
import { initialsOf } from '@/features/customers/list-alerts';
import { useLanguage } from '@/i18n/use-language';

const INK = '#212528';
const ORANGE = '#EC7A45';

export function DetailHeader({ onBack, onHistory, onEdit }: { onBack: () => void; onHistory?: () => void; onEdit?: () => void }) {
  const { t } = useLanguage();
  const round = { width: 44, height: 44, borderRadius: 22, backgroundColor: Brand.white, alignItems: 'center' as const, justifyContent: 'center' as const, borderWidth: 1, borderColor: Palette.border };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10 }}>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={t('common.back')} style={round}><Ionicons name="chevron-back" size={20} color={Brand.graphite} /></Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {onHistory ? <Pressable onPress={onHistory} accessibilityRole="button" accessibilityLabel={t('locations.late.history.open')} style={round}><Ionicons name="time-outline" size={20} color={Brand.graphite} /></Pressable> : null}
        {onEdit ? (
          <Pressable onPress={onEdit} accessibilityRole="button" style={{ minHeight: 44, borderRadius: 22, paddingHorizontal: 16, backgroundColor: INK, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="pencil" size={15} color={ORANGE} />
            <HText weight="bold" size={14} color={Brand.white}>{t('customer.edit')}</HText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function Shortcut({ icon, label, variant, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; variant: 'call' | 'plain' | 'dashed'; onPress: () => void }) {
  const bg = variant === 'call' ? '#CA531D' : variant === 'plain' ? 'rgba(255,255,255,0.1)' : 'transparent';
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={{ flex: 1, minHeight: 64, borderRadius: 18, backgroundColor: bg, borderWidth: variant === 'dashed' ? 1.5 : 0, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.35)', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
      <Ionicons name={icon} size={18} color={Brand.white} />
      <HText weight="bold" size={12} color={variant === 'dashed' ? 'rgba(255,255,255,0.8)' : Brand.white}>{label}</HText>
    </Pressable>
  );
}

/** Carte sombre : avatar d'initiales avec anneau dégradé orange, nom, type, raccourcis Appeler / WhatsApp / E-mail. */
export function HeroCard({ name, typeLabel, phone, email, onAddEmail }: { name: string; typeLabel: string; phone: string | null; email: string | null; onAddEmail: () => void }) {
  const { t } = useLanguage();
  const digits = (phone ?? '').replace(/\D/g, '');
  return (
    <View style={{ marginHorizontal: 16, borderRadius: 30, backgroundColor: INK, padding: 18, gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ width: 76, height: 76, alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={76} height={76} style={{ position: 'absolute' }}>
            <Defs><LinearGradient id="ring" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#F9A777" /><Stop offset="1" stopColor="#CA531D" /></LinearGradient></Defs>
            <Circle cx={38} cy={38} r={35} stroke="url(#ring)" strokeWidth={3.5} fill="none" />
          </Svg>
          <View style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: '#32393C', alignItems: 'center', justifyContent: 'center' }}>
            <HText font="display" weight="bold" size={20} color={Brand.white}>{initialsOf(name)}</HText>
          </View>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
          <HText font="display" weight="bold" size={22} color={Brand.white} numberOfLines={2}>{name}</HText>
          <View style={{ alignSelf: 'flex-start', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: 'rgba(255,255,255,0.12)' }}>
            <HText size={11} color="rgba(255,255,255,0.85)">{typeLabel}</HText>
          </View>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {phone ? <Shortcut icon="call-outline" label={t('customer.detail.call')} variant="call" onPress={() => void Linking.openURL(`tel:${phone}`)} /> : null}
        {phone ? <Shortcut icon="logo-whatsapp" label="WhatsApp" variant="plain" onPress={() => void Linking.openURL(`https://wa.me/${digits}`)} /> : null}
        {email ? <Shortcut icon="mail-outline" label={t('customer.fields.email')} variant="plain" onPress={() => void Linking.openURL(`mailto:${email}`)} /> : <Shortcut icon="add" label={t('customer.detail.addEmail')} variant="dashed" onPress={onAddEmail} />}
      </View>
    </View>
  );
}

export function SectionTitle({ children, right }: { children: string; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 4 }}>
      <HText font="display" weight="bold" size={19} color={Brand.graphite} style={{ flexShrink: 1 }}>{children}</HText>
      {right}
    </View>
  );
}

export function Pill({ label, tone, icon }: { label: string; tone: 'orange' | 'ink' | 'grey'; icon?: keyof typeof Ionicons.glyphMap }) {
  const bg = tone === 'orange' ? '#FFF3EB' : tone === 'ink' ? INK : '#F0F0EE';
  const fg = tone === 'orange' ? '#A8431A' : tone === 'ink' ? Brand.white : Brand.graphite;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 12, paddingHorizontal: 10, minHeight: 26, backgroundColor: bg }}>
      {icon ? <Ionicons name={icon} size={11} color={fg} /> : null}
      <HText weight="bold" size={11} color={fg}>{label}</HText>
    </View>
  );
}

export type InfoRowData = { label: string; value: string | null; mono?: boolean; onAdd?: () => void };

/** « Coordonnées » : une carte en liste ; une valeur vide devient une petite pastille « Ajouter » (ouvre la modification). */
export function InfoList({ rows }: { rows: InfoRowData[] }) {
  const { t } = useLanguage();
  return (
    <View style={{ borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, overflow: 'hidden' }}>
      {rows.map((r, i) => (
        <View key={r.label} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 52, paddingHorizontal: 16, borderBottomWidth: i === rows.length - 1 ? 0 : 1, borderBottomColor: '#EEEEEC' }}>
          <HText size={13} color={Palette.textSecondary}>{r.label}</HText>
          {r.value ? (
            <HText weight="bold" size={14} color={Brand.graphite} style={{ flexShrink: 1, textAlign: 'right', fontFamily: r.mono ? MONO : undefined }}>{r.value}</HText>
          ) : (
            <Pressable onPress={r.onAdd} accessibilityRole="button" accessibilityLabel={`${t('customer.detail.add')} ${r.label}`} style={{ minHeight: 30, borderRadius: 15, paddingHorizontal: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: '#B9B9B6', justifyContent: 'center' }}>
              <HText weight="bold" size={12} color={Palette.textSecondary}>{t('customer.detail.add')}</HText>
            </Pressable>
          )}
        </View>
      ))}
    </View>
  );
}

export function WhiteCard({ children, gap = 10 }: { children: React.ReactNode; gap?: number }) {
  return <View style={{ borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, padding: 16, gap }}>{children}</View>;
}

export function IconBadge({ icon, tone }: { icon: keyof typeof Ionicons.glyphMap; tone?: 'orange' | 'ink' | 'dashed' }) {
  return (
    <View style={{ width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: tone === 'orange' ? '#FFF3EB' : tone === 'dashed' ? 'transparent' : '#F0F0EE', borderWidth: tone === 'dashed' ? 1.5 : 0, borderStyle: 'dashed', borderColor: '#B9B9B6' }}>
      <Ionicons name={icon} size={20} color={tone === 'orange' ? '#CA531D' : tone === 'ink' ? INK : Palette.textSecondary} />
    </View>
  );
}
