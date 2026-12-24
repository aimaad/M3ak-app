import { Ionicons } from '@expo/vector-icons';
import { Linking, Platform, Pressable, TextInput, View } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import { HText, MicroLabel } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

import { formatPhoneGroups, initialsOf } from '../list-alerts';
import type { Customer } from '../types';

/** Police mono des numéros (téléphone, CIN, permis). */
export const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }) as string;
const INK = '#212528';

export type ListMode = 'active' | 'archived' | 'expiring';

export function ListHeader({ count, onAdd }: { count: number; onAdd: () => void }) {
  const { t } = useLanguage();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 10, paddingBottom: 14, gap: 12 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <HText font="display" weight="bold" size={30} color={Brand.graphite} numberOfLines={1}>{t('clients.title')}</HText>
        <HText size={13} color={Palette.textSecondary}>{t('clients.subtitle', { count })}</HText>
      </View>
      <Pressable onPress={onAdd} accessibilityRole="button" accessibilityLabel={t('clients.addClientA11y')} style={{ minHeight: 48, borderRadius: 24, paddingHorizontal: 16, backgroundColor: INK, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Ionicons name="add" size={20} color="#EC7A45" />
        <HText weight="bold" size={14} color={Brand.white}>{t('clients.addCta')}</HText>
      </Pressable>
    </View>
  );
}

/** Les 3 compteurs dans une bande sombre ; chacun filtre la liste. */
export function StatBand({ active, archived, expiring, mode, onMode }: { active: number; archived: number; expiring: number; mode: ListMode; onMode: (m: ListMode) => void }) {
  const { t } = useLanguage();
  const tiles: { key: ListMode; value: number; label: string }[] = [
    { key: 'active', value: active, label: t('clients.kpi.active') },
    { key: 'archived', value: archived, label: t('clients.kpi.archived') },
    { key: 'expiring', value: expiring, label: t('clients.kpi.docsExpirant') },
  ];
  return (
    <View style={{ marginHorizontal: 20, borderRadius: 22, backgroundColor: INK, flexDirection: 'row', overflow: 'hidden' }}>
      {tiles.map((tile) => {
        const on = mode === tile.key;
        return (
          <Pressable key={tile.key} onPress={() => onMode(tile.key)} accessibilityRole="button" accessibilityState={{ selected: on }} style={{ flex: 1, minHeight: 84, padding: 14, gap: 4, backgroundColor: on ? 'rgba(255,255,255,0.06)' : 'transparent', borderBottomWidth: 3, borderBottomColor: on ? '#EC7A45' : 'transparent' }}>
            <HText font="display" weight="bold" size={26} color={on ? '#EC7A45' : Brand.white}>{tile.value}</HText>
            <HText size={12} color="rgba(255,255,255,0.7)" style={{ flexShrink: 1 }}>{tile.label}</HText>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SearchRow({ value, onChange, onFilters, filtersOpen }: { value: string; onChange: (v: string) => void; onFilters: () => void; filtersOpen: boolean }) {
  const { t } = useLanguage();
  return (
    <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingTop: 14, alignItems: 'center' }}>
      <View style={{ flex: 1, minHeight: 52, borderRadius: 26, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 10 }}>
        <Ionicons name="search" size={18} color={Palette.textSecondary} />
        <InputLike value={value} onChange={onChange} placeholder={t('clients.searchPlaceholder')} />
      </View>
      <Pressable onPress={onFilters} accessibilityRole="button" accessibilityLabel={t('clients.filtersA11y')} accessibilityState={{ expanded: filtersOpen }} style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: filtersOpen ? INK : Brand.white, borderWidth: 1, borderColor: Palette.border, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="options-outline" size={20} color={filtersOpen ? Brand.white : Brand.graphite} />
      </Pressable>
    </View>
  );
}

function InputLike({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={Palette.textSecondary} style={{ flex: 1, fontSize: 15, color: Palette.textPrimary, paddingVertical: 12 }} />;
}

export function ListTitleRow({ mode, onToggleArchived }: { mode: ListMode; onToggleArchived: () => void }) {
  const { t } = useLanguage();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 18, paddingBottom: 10 }}>
      <MicroLabel color={Palette.textSecondary} size={11} track={0.14}>{t(`clients.list.${mode}`)}</MicroLabel>
      <Pressable onPress={onToggleArchived} accessibilityRole="button" hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 }}>
        <Ionicons name={mode === 'archived' ? 'people-outline' : 'archive-outline'} size={15} color={Brand.graphite} />
        <HText weight="bold" size={12} color={Brand.graphite}>{mode === 'archived' ? t('clients.seeActive') : t('clients.seeArchived')}</HText>
      </Pressable>
    </View>
  );
}

function Tag({ label, alert, mono }: { label: string; alert?: boolean; mono?: boolean }) {
  return (
    <View style={{ borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: alert ? '#FFF3EB' : '#F0F0EE' }}>
      <HText weight={alert ? 'bold' : 'regular'} size={11} color={alert ? '#A8431A' : Brand.graphite} style={mono ? { fontFamily: MONO } : undefined}>{label}</HText>
    </View>
  );
}

export function CustomerRow({ customer, sameName, noIdentity, last, onPress }: { customer: Customer; sameName: boolean; noIdentity: boolean; last: boolean; onPress: () => void }) {
  const { t } = useLanguage();
  const phone = formatPhoneGroups(customer.telephone);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={customer.nomComplet} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: last ? 0 : 1, borderBottomColor: '#EEEEEC' }}>
      <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: INK, alignItems: 'center', justifyContent: 'center' }}>
        <HText font="display" weight="bold" size={14} color={Brand.white}>{initialsOf(customer.nomComplet)}</HText>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
          <HText weight="bold" size={15} color={Brand.graphite} style={{ flexShrink: 1 }} numberOfLines={2}>{customer.nomComplet}</HText>
          <Tag label={t(`customer.type.${customer.typeClient}`)} />
        </View>
        {phone ? <HText size={13} color={Palette.textSecondary} style={{ fontFamily: MONO }}>{phone}</HText> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {customer.cinOuPasseport ? <Tag label={`${t('customer.fields.cin')} ${customer.cinOuPasseport}`} mono /> : null}
          {customer.email ? <Tag label={customer.email} /> : null}
          {sameName ? <Tag alert label={t('clients.alerts.sameName')} /> : null}
          {noIdentity ? <Tag alert label={t('clients.alerts.noIdentity')} /> : null}
        </View>
      </View>
      {customer.telephone ? (
        <Pressable onPress={() => void Linking.openURL(`tel:${customer.telephone}`)} accessibilityRole="button" accessibilityLabel={t('clients.callA11y', { name: customer.nomComplet })} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#F0F0EE', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="call-outline" size={18} color={Brand.graphite} />
        </Pressable>
      ) : null}
    </Pressable>
  );
}

export function EmptyDashed({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={{ marginHorizontal: 20, borderRadius: 22, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#C9C9C6', padding: 28, alignItems: 'center', gap: 10 }}>
      <Ionicons name={icon} size={26} color={Palette.textSecondary} />
      <HText size={13} color={Palette.textSecondary} style={{ textAlign: 'center' }}>{text}</HText>
    </View>
  );
}
