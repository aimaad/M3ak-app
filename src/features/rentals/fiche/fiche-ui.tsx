import { Ionicons } from '@expo/vector-icons';
import { Image, Pressable, View } from 'react-native';
import type { ReactNode } from 'react';

import { Brand, Palette } from '@/constants/theme';
import { HText, MicroLabel } from '@/features/dashboard/home-ui';
import { CompactPlate } from '@/features/rentals/booking/ui';
import { dayMonth, weekdayTime } from '@/features/rentals/tickets/format';
import { LOOKS, formatCountdown, type TicketClock, type TicketKind } from '@/features/rentals/tickets/model';
import { usePhotoSignedUrl } from '@/features/inspections/hooks';
import { useLanguage } from '@/i18n/use-language';

import type { DayCell, FichePill } from './model';

const NOTCH = 24;
const PILL_LOOK: Record<FichePill, { bg: string; border: string; fg: string; dot: string }> = {
  pending: { bg: '#F1F2F2', border: '#E2E4E5', fg: '#4A5153', dot: '#9AA4A8' },
  late: { bg: '#FFF5F7', border: '#F0A5B4', fg: '#A3213D', dot: '#C42B4B' },
  today: { bg: '#FFF8F4', border: '#F6C9B3', fg: '#B5481A', dot: '#CA531D' },
  run: { bg: '#E8F0FB', border: '#BFD3F2', fg: '#2D5FA6', dot: '#3B74C4' },
  close: { bg: '#FFFCF0', border: '#F0DC9A', fg: '#7A5A00', dot: '#E0B000' },
  next: { bg: '#F1F2F2', border: '#E2E4E5', fg: '#4A5153', dot: '#9AA4A8' },
  done: { bg: '#EAF6F0', border: '#BFE3D1', fg: '#1A7F53', dot: '#1A7F53' },
  cancelled: { bg: '#F1F2F2', border: '#E2E4E5', fg: '#4A5153', dot: '#9AA4A8' },
};

export function Card({ children, gap = 12 }: { children: ReactNode; gap?: number }) {
  return <View style={{ borderRadius: 22, backgroundColor: Palette.card, borderWidth: 1, borderColor: Palette.border, padding: 16, gap }}>{children}</View>;
}

export function CardTitle({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
      <MicroLabel color={Palette.textSecondary} size={10}>{children}</MicroLabel>
      {right}
    </View>
  );
}

/** En-tête : retour, « BILLET DE LOCATION » + numéro, partage. */
export function FicheHeader({ numero, onBack, onShare, onHistory }: { numero: string; onBack: () => void; onShare: () => void; onHistory?: () => void }) {
  const { t, language } = useLanguage();
  const round = { width: 44, height: 44, borderRadius: 22, backgroundColor: Palette.card, borderWidth: 1, borderColor: Palette.border, alignItems: 'center' as const, justifyContent: 'center' as const };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 6 }}>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={t('common.back')} style={round}>
        <Ionicons name={language === 'ar' ? 'chevron-forward' : 'chevron-back'} size={18} color={Palette.textPrimary} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <MicroLabel color={Palette.textSecondary} size={11}>{t('locations.fiche.title')}</MicroLabel>
        <HText weight="bold" size={14} style={{ writingDirection: 'ltr' }}>{numero}</HText>
      </View>
      {onHistory ? (
        <Pressable onPress={onHistory} accessibilityRole="button" accessibilityLabel={t('locations.late.history.open')} style={round}>
          <Ionicons name="time-outline" size={19} color={Palette.textPrimary} />
        </Pressable>
      ) : null}
      <Pressable onPress={onShare} accessibilityRole="button" accessibilityLabel={t('locations.fiche.share')} style={round}>
        <Ionicons name="share-outline" size={18} color={Palette.textPrimary} />
      </Pressable>
    </View>
  );
}

export function StatusPill({ pill }: { pill: FichePill }) {
  const { t } = useLanguage();
  const look = PILL_LOOK[pill];
  return (
    <View style={{ minHeight: 28, borderRadius: 14, backgroundColor: look.bg, borderWidth: 1, borderColor: look.border, paddingHorizontal: 11, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: look.dot }} />
      <MicroLabel color={look.fg} size={11}>{t(`locations.fiche.pill.${pill}`)}</MicroLabel>
    </View>
  );
}

function Field({ label, children, end }: { label: string; children: ReactNode; end?: boolean }) {
  return (
    <View style={{ flex: 1, gap: 3, alignItems: end ? 'flex-end' : 'flex-start' }}>
      <MicroLabel color={Palette.textSecondary} size={10}>{label}</MicroLabel>
      {children}
    </View>
  );
}

type TicketProps = {
  customerName: string; pill: FichePill; kind: TicketKind;
  start: string; end: string; days: number; progress: number;
  vehicleLabel: string; plate: string; place: string;
  clock: TicketClock; clockLabel: string; clockText: string | null; strip: DayCell[] | null; info: string; contractRow: ReactNode;
  nowMs: number;
};

/** Le billet : haut (client, dates, voiture), perforation, talon (compte à rebours, jours, contrat). */
export function TicketHero(p: TicketProps) {
  const { t, language } = useLanguage();
  const look = LOOKS[p.kind];
  const clockMain = p.clock.mode === 'text' ? p.clockText ?? '' : formatCountdown(p.clock.seconds);
  return (
    <View style={{ borderRadius: 28, backgroundColor: Palette.card, borderWidth: 1, borderColor: Palette.border, overflow: 'hidden' }}>
      <View style={{ padding: 20, gap: 16 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <MicroLabel color={Palette.textSecondary} size={10}>{t('locations.fiche.customer')}</MicroLabel>
            <HText weight="bold" size={16} numberOfLines={1} track={0.06}>{p.customerName.toLocaleUpperCase()}</HText>
          </View>
          <StatusPill pill={p.pill} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
          <Field label={t('locations.fiche.start')}>
            <HText font="display" weight="bold" size={30} track={-0.02}>{dayMonth(p.start, language).toLocaleUpperCase()}</HText>
            <HText size={12} color={Palette.textSecondary}>{weekdayTime(p.start, language)}</HText>
          </Field>
          <View style={{ flex: 1, alignItems: 'center', gap: 6, paddingBottom: 18 }}>
            <HText weight="bold" size={11} color={Palette.textSecondary}>{t('locations.tickets.days', { count: p.days })}</HText>
            <View style={{ alignSelf: 'stretch', height: 2, borderRadius: 1, backgroundColor: Palette.border, overflow: 'hidden', flexDirection: 'row' }}>
              <View style={{ width: `${p.progress}%`, backgroundColor: look.bar }} />
            </View>
          </View>
          <Field label={t('locations.fiche.end')} end>
            <HText font="display" weight="bold" size={30} track={-0.02}>{dayMonth(p.end, language).toLocaleUpperCase()}</HText>
            <HText size={12} color={Palette.textSecondary}>{weekdayTime(p.end, language)}</HText>
          </Field>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Field label={t('locations.fiche.car')}><HText weight="bold" size={13} numberOfLines={1}>{p.vehicleLabel}</HText></Field>
          <Field label={t('locations.fiche.plate')}><CompactPlate plate={p.plate} /></Field>
          <Field label={t('locations.fiche.place')} end><HText weight="bold" size={13} numberOfLines={1}>{p.place}</HText></Field>
        </View>
      </View>

      <View style={{ height: NOTCH, justifyContent: 'center' }} pointerEvents="none">
        <View style={{ marginHorizontal: 20, borderTopWidth: 2, borderStyle: 'dashed', borderColor: '#DADDDE' }} />
        <View style={{ position: 'absolute', start: -NOTCH / 2 - 1, width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2, backgroundColor: Palette.background, borderWidth: 1, borderColor: Palette.border }} />
        <View style={{ position: 'absolute', end: -NOTCH / 2 - 1, width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2, backgroundColor: Palette.background, borderWidth: 1, borderColor: Palette.border }} />
      </View>

      <View style={{ padding: 20, paddingTop: 12, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <MicroLabel color={look.label} size={10}>{p.clockLabel}</MicroLabel>
            <HText font="display" weight="bold" size={p.clock.mode === 'text' ? 20 : 27} style={{ writingDirection: 'ltr', textAlign: language === 'ar' ? 'right' : 'left' }}>{clockMain}</HText>
          </View>
          {p.strip ? (
            <View style={{ flexDirection: 'row', gap: 4 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {p.strip.map((cell, i) => (
                <View key={i} style={{ width: 8, height: 26, borderRadius: 4, backgroundColor: cell === 'today' ? Brand.orange : cell === 'past' ? look.bar : Palette.border }} />
              ))}
            </View>
          ) : null}
        </View>
        {p.info ? <HText size={12} color={Palette.textSecondary}>{p.info}</HText> : null}
        {p.contractRow}
      </View>
    </View>
  );
}

export function ContractRow({ ok, title, sub, onPress }: { ok: boolean; title: string; sub: string; onPress: () => void }) {
  const { language } = useLanguage();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={{ borderRadius: 14, backgroundColor: Palette.background, borderWidth: 1, borderColor: Palette.border, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Ionicons name={ok ? 'shield-checkmark-outline' : 'document-text-outline'} size={20} color={ok ? Palette.success : Palette.textSecondary} />
      <View style={{ flex: 1 }}>
        <HText weight="bold" size={13}>{title}</HText>
        <HText size={11} color={Palette.textSecondary}>{sub}</HText>
      </View>
      <Ionicons name={language === 'ar' ? 'chevron-back' : 'chevron-forward'} size={14} color={Palette.textPrimary} />
    </Pressable>
  );
}

export type QuickAction = { key: string; label: string; icon: keyof typeof Ionicons.glyphMap; color: string; onPress: () => void; disabled?: boolean };
export function QuickActions({ actions }: { actions: QuickAction[] }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {actions.map((a) => (
        <Pressable key={a.key} onPress={a.onPress} disabled={a.disabled} accessibilityRole="button" accessibilityState={{ disabled: !!a.disabled }} style={{ flex: 1, minHeight: 78, borderRadius: 18, backgroundColor: Palette.card, borderWidth: 1, borderColor: Palette.border, alignItems: 'center', justifyContent: 'center', gap: 7, opacity: a.disabled ? 0.4 : 1 }}>
          <Ionicons name={a.icon} size={20} color={a.color} />
          <HText weight="semibold" size={11}>{a.label}</HText>
        </Pressable>
      ))}
    </View>
  );
}

/** Carte d'action principale (départ ou retour) : 3 étapes et un bouton. Orange plein (pas d'ombre teintée). */
export function MainActionCard({ title, dateLabel, steps, cta, onPress }: { title: string; dateLabel: string; steps: { key: string; label: string; status: 'done' | 'current' | 'locked' }[]; cta: string; onPress: () => void }) {
  const { language } = useLanguage();
  return (
    <View style={{ borderRadius: 24, backgroundColor: Brand.orange, padding: 18, gap: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <HText font="display" weight="bold" size={19} color="#FFFFFF">{title}</HText>
        <HText weight="bold" size={12} color="#FFE1D2">{dateLabel}</HText>
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {steps.map((s, i) => (
          <View key={s.key} style={{ flex: 1, gap: 6 }}>
            <View style={{ height: 4, borderRadius: 2, backgroundColor: s.status === 'done' ? '#FFFFFF' : s.status === 'current' ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.35)' }} />
            <HText size={11} color="#FFE1D2">{`${i + 1} · ${s.label}`}</HText>
          </View>
        ))}
      </View>
      <Pressable onPress={onPress} accessibilityRole="button" style={{ minHeight: 50, borderRadius: 16, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}>
        <HText weight="bold" size={14} color={Palette.textPrimary}>{cta}</HText>
        <Ionicons name={language === 'ar' ? 'arrow-back' : 'arrow-forward'} size={14} color={Palette.textPrimary} />
      </Pressable>
    </View>
  );
}

export function PhotoThumb({ path, more }: { path: string; more?: number }) {
  const { data } = usePhotoSignedUrl(path);
  return (
    <View style={{ flex: 1, aspectRatio: 1, borderRadius: 12, overflow: 'hidden', backgroundColor: '#EEF0F0' }}>
      {data ? <Image source={{ uri: data }} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}
      {more ? (
        <View style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, backgroundColor: 'rgba(32,37,39,0.6)', alignItems: 'center', justifyContent: 'center' }}>
          <HText weight="bold" size={14} color="#FFFFFF">{`+${more}`}</HText>
        </View>
      ) : null}
    </View>
  );
}

export function PaymentRow({ label, value, valueColor, last }: { label: string; value: string; valueColor?: string; last?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingVertical: 8, borderBottomWidth: last ? 0 : 1, borderBottomColor: '#EEF0F0' }}>
      <HText size={13} color={Palette.textSecondary} style={{ flex: 1 }}>{label}</HText>
      <HText size={13} weight="semibold" color={valueColor ?? Palette.textPrimary}>{value}</HText>
    </View>
  );
}

export function HistoryRow({ title, detail, first, last }: { title: string; detail: string; first: boolean; last: boolean }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <View style={{ alignItems: 'center' }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, marginTop: 4, backgroundColor: first ? Brand.orangeLight : '#C9CDCF' }} />
        {last ? null : <View style={{ width: 2, flex: 1, backgroundColor: '#EEF0F0' }} />}
      </View>
      <View style={{ flex: 1, gap: 1, paddingBottom: 12 }}>
        <HText weight="semibold" size={13}>{title}</HText>
        <HText size={12} color={Palette.textSecondary}>{detail}</HText>
      </View>
    </View>
  );
}
