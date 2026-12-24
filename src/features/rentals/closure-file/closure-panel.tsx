import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { Button } from '@/components/form';
import { Brand, Palette } from '@/constants/theme';
import { HText, MicroLabel } from '@/features/dashboard/home-ui';
import { errorDetail } from '@/features/return/error-detail';
import { useLanguage } from '@/i18n/use-language';

import { useClosureState, useCloseFile, useConfirmDue, useConfirmRefund } from './hooks';
import { canConfirmClosure, closureSteps, DUE_METHODS, REFUND_METHODS, type DueMethod, type RefundMethod } from './model';

const money = (n: number | null) => (n === null ? '' : `${Math.round(n).toLocaleString('fr-FR')} MAD`);
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('fr-FR') : '');

function MethodChips<T extends string>({ methods, value, onChange, scope }: { methods: T[]; value: T | null; onChange: (m: T) => void; scope: string }) {
  const { t } = useLanguage();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {methods.map((m) => {
        const on = value === m;
        return (
          <Pressable key={m} onPress={() => onChange(m)} accessibilityRole="radio" accessibilityState={{ selected: on }} style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1.5, borderColor: on ? Brand.orange : Palette.border, backgroundColor: on ? '#FFF3EB' : Palette.card, alignItems: 'center', justifyContent: 'center' }}>
            <HText size={13} weight={on ? 'bold' : 'regular'} color={on ? '#A8431A' : Palette.textPrimary}>{t(`locations.dossier.closure.methods.${scope}.${m}`)}</HText>
          </Pressable>
        );
      })}
    </View>
  );
}

function StepRow({ done, title, detail, children }: { done: boolean; title: string; detail?: string; children?: React.ReactNode }) {
  return (
    <View style={{ gap: 10, borderRadius: 20, borderWidth: 1, borderColor: done ? Palette.border : Brand.orange, backgroundColor: Palette.card, padding: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Ionicons name={done ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={done ? Palette.success : Brand.orange} />
        <View style={{ flex: 1, gap: 2 }}>
          <HText weight="bold" size={14} color={Palette.textPrimary} style={{ flexShrink: 1 }}>{title}</HText>
          {detail ? <HText size={12} color={Palette.textSecondary} style={{ flexShrink: 1 }}>{detail}</HText> : null}
        </View>
      </View>
      {children}
    </View>
  );
}

/** Dernière étape du dossier : caution rendue, dégâts payés, puis UN bouton « Confirmer la clôture » qui verrouille le dossier. */
export function ClosurePanel({ rentalId, onGoToPayment, onDone }: { rentalId: string; onGoToPayment?: () => void; onDone?: () => void }) {
  const { t } = useLanguage();
  const state = useClosureState(rentalId).data;
  const refund = useConfirmRefund(rentalId);
  const due = useConfirmDue(rentalId);
  const close = useCloseFile(rentalId);
  const [refundMethod, setRefundMethod] = useState<RefundMethod | null>(null);
  const [dueMethod, setDueMethod] = useState<DueMethod | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!state) return <ActivityIndicator color={Palette.primary} />;
  const steps = Object.fromEntries(closureSteps(state).map((s) => [s.key, s])) as Record<string, { applies: boolean; done: boolean }>;
  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try { await action(); } catch (cause) { setError(errorDetail(cause)); }
  };

  if (state.closedAt) {
    return (
      <View style={{ gap: 8, borderRadius: 24, backgroundColor: Palette.card, borderWidth: 1, borderColor: Palette.border, padding: 16 }}>
        <MicroLabel color={Palette.success} size={11} track={0.14}>{t('locations.dossier.closure.closedTitle')}</MicroLabel>
        <HText size={13} color={Palette.textSecondary}>{t('locations.dossier.closure.closedNote', { date: day(state.closedAt), name: state.closedBy ?? '' })}</HText>
      </View>
    );
  }
  const ready = canConfirmClosure(state);
  return (
    <View style={{ gap: 12 }}>
      <MicroLabel color="#B5481A" size={11} track={0.14}>{t('locations.dossier.closure.title')}</MicroLabel>
      <HText size={13} color={Palette.textSecondary}>{t('locations.dossier.closure.intro')}</HText>

      <StepRow done={!steps.retenue.applies || steps.retenue.done} title={t('locations.dossier.closure.retenue')} detail={steps.retenue.applies && !steps.retenue.done ? t('locations.dossier.closure.retenueTodo') : undefined} />

      {steps.refund.applies ? (
        <StepRow
          done={steps.refund.done}
          title={t('locations.dossier.closure.refundTitle', { amount: money(state.toReturn) })}
          detail={steps.refund.done ? t('locations.dossier.closure.refundDone', { method: t(`locations.dossier.closure.methods.refund.${state.refundMethod}`), date: day(state.refundedAt), name: state.refundedBy ?? '' }) : t('locations.dossier.closure.refundHint')}
        >
          {!steps.refund.done && state.canAct ? (
            <>
              <MethodChips methods={REFUND_METHODS} value={refundMethod} onChange={setRefundMethod} scope="refund" />
              <Button label={t('locations.dossier.closure.refundCta')} loadingLabel={t('locations.dossier.closure.saving')} loading={refund.isPending} disabled={!refundMethod} onPress={() => refundMethod && void run(() => refund.mutateAsync(refundMethod))} />
            </>
          ) : null}
        </StepRow>
      ) : null}

      {steps.due.applies ? (
        <StepRow
          done={steps.due.done}
          title={t('locations.dossier.closure.dueTitle', { amount: money(state.dueAmount) })}
          detail={steps.due.done ? t('locations.dossier.closure.dueDone', { method: t(`locations.dossier.closure.methods.due.${state.dueMethod}`), date: day(state.dueCollectedAt), name: '' }) : t('locations.dossier.closure.dueHint')}
        >
          {!steps.due.done && state.canAct ? (
            <>
              <MethodChips methods={DUE_METHODS} value={dueMethod} onChange={setDueMethod} scope="due" />
              <Button label={t('locations.dossier.closure.dueCta')} loadingLabel={t('locations.dossier.closure.saving')} loading={due.isPending} disabled={!dueMethod} onPress={() => dueMethod && void run(() => due.mutateAsync(dueMethod))} />
            </>
          ) : null}
        </StepRow>
      ) : null}

      {steps.balance.applies ? (
        <StepRow done={false} title={t('locations.dossier.closure.balanceTitle', { amount: money(state.balance) })} detail={t('locations.dossier.closure.balanceHint')}>
          {onGoToPayment ? <Button variant="secondary" label={t('locations.dossier.closure.balanceCta')} onPress={onGoToPayment} /> : null}
        </StepRow>
      ) : null}

      {error ? <HText size={12} color={Palette.error}>{`${t('locations.dossier.closure.error')} (${error})`}</HText> : null}
      {!state.canAct ? <HText size={12} color={Palette.textSecondary}>{t('locations.dossier.close.managerOnly')}</HText> : null}
      {state.canAct ? (
        <>
          <Button label={t('locations.dossier.closure.confirm')} loadingLabel={t('locations.dossier.closure.confirming')} loading={close.isPending} disabled={!ready} onPress={() => void run(async () => { await close.mutateAsync(); onDone?.(); })} />
          {!ready ? <HText size={12} color={Palette.textSecondary}>{t('locations.dossier.closure.confirmDisabled')}</HText> : null}
        </>
      ) : null}
    </View>
  );
}
