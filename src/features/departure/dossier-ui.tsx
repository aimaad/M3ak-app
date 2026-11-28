// Éléments du dossier de la location : en-tête photo, période, carte « Départ du client » / « Retour du client », chiffres du propriétaire.
import { Pressable, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Brand, Palette } from '@/constants/theme';
import { RentalStatusBadge } from '@/features/rentals/rental-status-badge';
import type { Rental } from '@/features/rentals/types';
import { VehicleImage } from '@/features/vehicles/vehicle-image';
import type { Vehicle } from '@/features/vehicles/types';
import { displayName } from '@/features/vehicles/detail/names';
import { useLanguage } from '@/i18n/use-language';

import type { DepartStepKey, StepStatus } from './flow';

const money = (n: number) => `${n.toLocaleString('fr-FR')} MAD`;

export function DossierHeader({ rental, vehicle, customerName }: { rental: Rental; vehicle: Vehicle | null | undefined; customerName: string }) {
  return (
    <View className="gap-3">
      {vehicle ? (
        <VehicleImage vehicle={vehicle} height={190} radius={24}>
          <View style={{ position: 'absolute', left: 12, top: 12, right: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <RentalStatusBadge status={rental.statut} />
            <ThemedText type="small" style={{ color: '#fff', fontWeight: '700' }}>{rental.numero}</ThemedText>
          </View>
        </VehicleImage>
      ) : null}
      <View className="gap-0.5">
        <ThemedText type="subtitle">{vehicle ? displayName(vehicle) : '—'}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">{vehicle?.immatriculation ?? ''} · {customerName}</ThemedText>
      </View>
    </View>
  );
}

export function PeriodCard({ rental }: { rental: Rental }) {
  const { t, language } = useLanguage();
  const locale = language === 'ar' ? 'ar' : 'fr-FR';
  const start = new Date(rental.dateDebutPrevue);
  const end = new Date(rental.dateFinPrevue);
  const fmt = (d: Date) => `${d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })} ${d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}`;
  const days = rental.dureeJours ?? Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86_400_000));
  return (
    <View className="flex-row items-center gap-3 rounded-3xl border border-border bg-card p-4">
      <View className="flex-1 gap-0.5">
        <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 11 }}>{t('departure.dossier.start_label')}</ThemedText>
        <ThemedText type="smallBold">{fmt(start)}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">{rental.lieuDepart ?? t('departure.dossier.atAgency')}</ThemedText>
      </View>
      <View className="rounded-full bg-background px-3 py-1"><ThemedText type="small">{t('departure.dossier.duration', { count: days })}</ThemedText></View>
      <View className="flex-1 items-end gap-0.5">
        <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 11 }}>{t('departure.dossier.end_label')}</ThemedText>
        <ThemedText type="smallBold">{fmt(end)}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">{rental.lieuRetour ?? t('departure.dossier.atAgency')}</ThemedText>
      </View>
    </View>
  );
}

/** Jours avant une date, texte lisible (« Aujourd'hui », « Dans 6 jours », « En retard »). */
export function daysLabel(iso: string, now: number, t: (key: string, o?: Record<string, unknown>) => string): string {
  const diff = Math.ceil((new Date(iso).getTime() - now) / 86_400_000);
  if (diff < 0) return t('departure.dossier.late');
  if (diff === 0) return t('departure.dossier.today');
  return t('departure.dossier.inDays', { count: diff });
}

export function DepartCard({ rental, steps, now, statusLine, resume, onStart }: { rental: Rental; steps: { key: DepartStepKey; status: StepStatus }[]; now: number; statusLine: string; resume: boolean; onStart: () => void }) {
  const { t, language } = useLanguage();
  const locale = language === 'ar' ? 'ar' : 'fr-FR';
  const start = new Date(rental.dateDebutPrevue);
  return (
    <View className="gap-3 rounded-3xl p-4" style={{ backgroundColor: Brand.graphite }}>
      <ThemedText type="subtitle" style={{ color: '#fff' }}>{t('departure.dossier.departTitle')}</ThemedText>
      <View className="flex-row items-center justify-between">
        <ThemedText type="small" style={{ color: 'rgba(255,255,255,0.8)' }}>{start.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })} · {start.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })} · {t('departure.dossier.departMinutes')}</ThemedText>
        <ThemedText type="small" style={{ color: Brand.orange, fontWeight: '700' }}>{daysLabel(rental.dateDebutPrevue, now, t)}</ThemedText>
      </View>
      <View className="flex-row gap-1.5">
        {steps.map((s) => (
          <View key={s.key} className="flex-1 gap-1">
            <View style={{ height: 4, borderRadius: 2, backgroundColor: s.status === 'done' ? Brand.orange : s.status === 'current' ? 'rgba(202,83,29,0.55)' : 'rgba(255,255,255,0.25)' }} />
            <ThemedText type="small" style={{ color: 'rgba(255,255,255,0.85)', fontSize: 11 }}>{t(`departure.steps.${s.key}`)}</ThemedText>
          </View>
        ))}
      </View>
      <Pressable onPress={onStart} accessibilityRole="button" className="items-center rounded-full py-4" style={{ backgroundColor: Brand.orange }}>
        <ThemedText type="smallBold" style={{ color: '#fff', fontSize: 16 }}>{resume ? t('departure.dossier.resumeDepart') : t('departure.dossier.start')}</ThemedText>
      </Pressable>
      <ThemedText type="small" style={{ color: 'rgba(255,255,255,0.7)' }}>{statusLine}</ThemedText>
    </View>
  );
}

export function ReturnCard({ rental, steps, now, resume, onStart }: { rental: Rental; steps: { key: 'etat' | 'retenue' | 'cloture'; status: StepStatus }[]; now: number; resume: boolean; onStart: () => void }) {
  const { t, language } = useLanguage();
  const locale = language === 'ar' ? 'ar' : 'fr-FR';
  const end = new Date(rental.dateFinPrevue);
  return (
    <View className="gap-3 rounded-3xl p-4" style={{ backgroundColor: Brand.graphite }}>
      <ThemedText type="subtitle" style={{ color: '#fff' }}>{t('departure.dossier.returnTitle')}</ThemedText>
      <View className="flex-row items-center justify-between">
        <ThemedText type="small" style={{ color: 'rgba(255,255,255,0.8)' }}>{end.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })} · {end.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</ThemedText>
        <ThemedText type="small" style={{ color: Brand.orange, fontWeight: '700' }}>{daysLabel(rental.dateFinPrevue, now, t)}</ThemedText>
      </View>
      <View className="flex-row gap-1.5">
        {steps.map((s) => (
          <View key={s.key} className="flex-1 gap-1">
            <View style={{ height: 4, borderRadius: 2, backgroundColor: s.status === 'done' ? Brand.orange : s.status === 'current' ? 'rgba(202,83,29,0.55)' : 'rgba(255,255,255,0.25)' }} />
            <ThemedText type="small" style={{ color: 'rgba(255,255,255,0.85)', fontSize: 11 }}>{t(`retour.steps.${s.key}`)}</ThemedText>
          </View>
        ))}
      </View>
      <Pressable onPress={onStart} accessibilityRole="button" className="items-center rounded-full py-4" style={{ backgroundColor: Brand.orange }}>
        <ThemedText type="smallBold" style={{ color: '#fff', fontSize: 16 }}>{resume ? t('retour.etat.resume') : t('departure.dossier.returnStart')}</ThemedText>
      </Pressable>
    </View>
  );
}

/** Total, À encaisser, Caution : propriétaire et responsable seulement. */
export function FiguresRow({ total, toCollect, deposit }: { total: number; toCollect: number; deposit: number }) {
  const { t } = useLanguage();
  const cells: [string, number][] = [[t('departure.dossier.figures.total'), total], [t('departure.dossier.figures.toCollect'), toCollect], [t('departure.dossier.figures.deposit'), deposit]];
  return (
    <View className="flex-row gap-2">
      {cells.map(([label, value]) => (
        <View key={label} className="flex-1 gap-1 rounded-2xl border border-border bg-card p-3">
          <ThemedText type="small" themeColor="textSecondary" style={{ fontSize: 11 }}>{label}</ThemedText>
          <ThemedText type="smallBold" style={{ color: Palette.textPrimary }}>{money(value)}</ThemedText>
        </View>
      ))}
    </View>
  );
}
