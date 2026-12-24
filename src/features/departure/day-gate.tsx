import type { ReactNode } from 'react';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Palette } from '@/constants/theme';
import { useAmountRights } from '@/features/agency/amount-rights';
import { parseAdvanceConflict, type AdvanceStartResult } from '@/features/contracts/api';
import { useAdvanceRentalStart, usePriceDecision } from '@/features/contracts/hooks';
import { errorDetail } from '@/features/return/error-detail';
import { useRental } from '@/features/rentals/hooks';
import { useLanguage } from '@/i18n/use-language';

import { formatDay, formatLocalStamp, wrongDepartureDay } from './day';
import type { DepartStepKey } from './flow';
import { WizardHeader } from './wizard-header';

/**
 * « Départ prévu le … » : le départ n'est possible que le jour prévu. Le bouton avance le début à aujourd'hui (le serveur vérifie que la voiture
 * est libre) ; la durée change, donc le prix doit pouvoir suivre : avec le droit « Modifier les montants », recalcul serveur ou conserver ;
 * sans ce droit, le prix est gardé et une note « Prix à revoir » part dans les Priorités.
 */
export function DepartureDayPanel({ rentalId, plannedDay, onContinue, onAdvanced }: { rentalId: string; plannedDay: string | null; onContinue: () => void; onAdvanced?: () => void }) {
  const { t } = useLanguage();
  const rights = useAmountRights();
  const advance = useAdvanceRentalStart();
  const decide = usePriceDecision();
  const [result, setResult] = useState<AdvanceStartResult | null>(null);
  const [decided, setDecided] = useState<'recalculated' | 'kept' | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** Message précis quand le serveur donne la cause ; sinon le message général suivi de la cause courte (pour pouvoir la diagnostiquer). */
  function errorText(e: unknown): string {
    const detail = errorDetail(e);
    if (detail.startsWith('rental_end_in_past')) return t('departure.dayGate.endInPast');
    if (detail.startsWith('rental_departure_already_recorded_or_invalid_state')) return t('departure.dayGate.invalidState');
    return `${t('departure.dayGate.error')} (${detail})`;
  }

  function onAdvance() {
    setError(null);
    advance.mutate(rentalId, {
      onSuccess: (r) => { setResult(r); onAdvanced?.(); },
      onError: (e) => {
        const conflict = parseAdvanceConflict(e);
        setError(conflict
          ? t('departure.dayGate.conflict', { client: conflict.client, start: formatLocalStamp(conflict.start), end: formatLocalStamp(conflict.end) })
          : errorText(e));
      },
    });
  }

  function choose(recalculate: boolean) {
    setError(null);
    decide.mutate({ rentalId, recalculate }, {
      onSuccess: () => setDecided(recalculate ? 'recalculated' : 'kept'),
      onError: () => setError(t('departure.dayGate.error')),
    });
  }

  if (result) {
    const needsChoice = result.review && rights.canEdit && decided === null;
    return (
      <View className="gap-3 rounded-3xl border border-border bg-card p-4">
        <ThemedText type="smallBold" style={{ color: Palette.success }}>✓ {t('departure.dayGate.advanced')}</ThemedText>
        {result.dureeOld !== result.dureeNew ? (
          <ThemedText type="smallBold">{t('departure.dayGate.duration', { from: result.dureeOld, to: result.dureeNew })}</ThemedText>
        ) : null}
        {needsChoice ? (
          <View className="gap-2">
            <ThemedText type="small" themeColor="textSecondary">{t('departure.dayGate.priceQuestion')}</ThemedText>
            <Button label={t('departure.dayGate.recalculate')} loading={decide.isPending} onPress={() => choose(true)} />
            <Button label={t('departure.dayGate.keep')} variant="secondary" loading={decide.isPending} onPress={() => choose(false)} />
          </View>
        ) : (
          <View className="gap-2">
            {decided === 'recalculated' ? <ThemedText type="small" themeColor="textSecondary">{t('departure.dayGate.recalculated')}</ThemedText> : null}
            {decided === 'kept' ? <ThemedText type="small" themeColor="textSecondary">{t('departure.dayGate.kept')}</ThemedText> : null}
            {result.review && !rights.canEdit ? <ThemedText type="small" themeColor="textSecondary">{t('departure.dayGate.reviewNote')}</ThemedText> : null}
            <Button label={t('departure.dayGate.continue')} onPress={onContinue} />
          </View>
        )}
        {error ? <ThemedText type="small" style={{ color: Palette.error }}>{error}</ThemedText> : null}
      </View>
    );
  }

  return (
    <View className="gap-3 rounded-3xl border border-border bg-card p-4">
      <ThemedText type="subtitle">{t('departure.dayGate.title', { date: plannedDay ? formatDay(plannedDay) : '' })}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">{t('departure.dayGate.body')}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">{t('departure.dayGate.note')}</ThemedText>
      <Button label={t('departure.dayGate.advance')} loading={advance.isPending} onPress={onAdvance} />
      {error ? <ThemedText type="small" style={{ color: Palette.error }}>{error}</ThemedText> : null}
    </View>
  );
}

/**
 * Porte d'entrée du parcours de départ : avant toute vérification de documents ou photo, une location dont le début prévu n'est pas aujourd'hui
 * affiche « Départ prévu le … » et le bouton « Avancer le départ à aujourd'hui » à la place du parcours. Le serveur refuse aussi à la signature.
 */
export function DepartureDayGate({ id, current, children }: { id: string; current: DepartStepKey; children: ReactNode }) {
  const { data: rental, isLoading } = useRental(id);
  // Après l'avance, la location est relue (le jour devient aujourd'hui) mais le panneau reste jusqu'à « Continuer ».
  const [passed, setPassed] = useState(false);
  const [advancedHere, setAdvancedHere] = useState(false);
  const planned = wrongDepartureDay(rental);

  if (isLoading) return <SafeAreaView className="flex-1 items-center justify-center bg-background"><ActivityIndicator color={Palette.primary} /></SafeAreaView>;
  if ((planned || advancedHere) && !passed) {
    return (
      <SafeAreaView className="flex-1 bg-background" edges={['top', 'left', 'right', 'bottom']}>
        <WizardHeader current={current} subtitle="" />
        <View className="gap-4 px-5 pt-3">
          <DepartureDayPanel rentalId={id} plannedDay={planned} onContinue={() => setPassed(true)} onAdvanced={() => setAdvancedHere(true)} />
        </View>
      </SafeAreaView>
    );
  }
  return <>{children}</>;
}
