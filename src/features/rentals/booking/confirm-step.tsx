import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { I18nManager, Pressable, View } from 'react-native';

import { Segmented } from '@/components/form/choices';
import { TextField } from '@/components/text-field';
import { Brand, Palette } from '@/constants/theme';
import { rentalWarnings } from '@/features/compliance/logic';
import { useVehicleCompliance } from '@/features/compliance/hooks';
import { HText } from '@/features/dashboard/home-ui';
import type { Customer } from '@/features/customers/types';
import { displayName } from '@/features/vehicles/detail/names';
import { VehicleImage } from '@/features/vehicles/vehicle-image';
import type { Vehicle } from '@/features/vehicles/types';
import { useLanguage } from '@/i18n/use-language';

import type { RentableAccessory } from '../accessories-logic';
import type { PriceBreakdown } from '../pricing';
import { CAUTION_STEP, DEPOSIT_CHOICES, depositAmount, placeFor, type BookingDraft, type BookingStep, type DepositRatio } from './draft';
import { AccessoriesSection } from './accessories-section';
import { PriceSheet } from './price-sheet';
import { CompactPlate, SmallLabel, WhiteCard } from './ui';

type Props = {
  draft: BookingDraft;
  update: (patch: Partial<BookingDraft>) => void;
  vehicle: Vehicle;
  customer: Customer;
  canSeePrices: boolean;
  breakdown: PriceBreakdown;
  total: number;
  startISO: string;
  endISO: string;
  money: (value: number) => string;
  clientRentals: number;
  driversLabel: string;
  durationLabel: string;
  /** Accessoires proposés à la location sur cette période (le prix par jour n'est renseigné que pour le propriétaire). */
  accessoryItems: RentableAccessory[];
  /** Total des accessoires (propriétaire seulement ; 0 pour l'employé, le serveur calcule). */
  accessoriesTotal: number;
  onGoTo: (step: BookingStep) => void;
};

const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('');

function Dashed() {
  return <View style={{ marginHorizontal: 14, height: 0, borderTopWidth: 1, borderStyle: 'dashed', borderColor: Brand.strokeOnDark }} />;
}

/**
 * Une seule carte jaune pour les alertes de la voiture (assurance, visite technique, vignette) : elle NOMME chaque point à vérifier
 * et « Voir » ouvre l'onglet Échéances de la voiture, là où on enregistre l'assurance ou la visite. Jamais bloquante.
 */
function AlertLine({ vehicleId, startISO, endISO, vehicle }: { vehicleId: string; startISO: string; endISO: string; vehicle: Vehicle }) {
  const { t, language } = useLanguage();
  const compliance = useVehicleCompliance(vehicleId);
  if (!compliance.data) return null;
  const warnings = rentalWarnings(compliance.data, vehicle, new Date(startISO), new Date(endISO), new Date());
  if (warnings.length === 0) return null;
  const day = (iso: string | null) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString(language === 'ar' ? 'ar-MA' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
  const critical = warnings.find((warning) => warning.code === 'expired' && (warning.kind === 'assurance' || warning.kind === 'visite_technique'));
  const open = () => router.push({ pathname: '/flotte/[id]/modifier', params: critical ? { id: vehicleId, tab: 'echeances', regulariser: critical.kind } : { id: vehicleId, tab: 'echeances' } });
  return (
    <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`${t('locations.booking.confirm.alerts', { count: warnings.length })} ${t('locations.booking.confirm.alertsOpen')}`} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 12, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: Brand.warningOnDark, backgroundColor: '#FFF8E1', minHeight: 56 }}>
      <Ionicons name="warning-outline" size={18} color={Palette.warning} style={{ marginTop: 2 }} />
      <View style={{ flex: 1, gap: 4 }}>
        <HText weight="semibold" size={13} color={Palette.warning}>
          {t('locations.booking.confirm.alerts', { count: warnings.length })}
        </HText>
        {warnings.map((warning) => (
          <HText key={`${warning.kind}:${warning.code}`} size={12} color={Palette.warning}>
            {`• ${t(`vehicleDetail.compliance.warnings.${warning.kind}.${warning.code}`, { date: day(warning.due) })}`}
          </HText>
        ))}
        <HText size={12} color={Palette.warning}>
          {t('locations.booking.confirm.alertsSub')}
        </HText>
      </View>
      <HText weight="bold" size={13} color={Palette.warning}>
        {t('locations.booking.confirm.alertsOpen')}
      </HText>
    </Pressable>
  );
}

function CautionStepper({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const { t } = useLanguage();
  const button = (symbol: string, label: string, next: number, disabled: boolean) => (
    <Pressable onPress={() => onChange(next)} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: Palette.surface, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : 1 }}>
        <HText size={20}>{symbol}</HText>
      </View>
    </Pressable>
  );
  return (
    <View style={{ flex: 1, height: 52, borderRadius: 16, borderWidth: 1, borderColor: Palette.border, backgroundColor: Brand.white, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 }}>
      {button('−', t('locations.booking.confirm.cautionMinus', { step: CAUTION_STEP }), Math.max(0, value - CAUTION_STEP), value <= 0)}
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
        <HText weight="bold" size={16}>
          {value.toLocaleString('fr-FR')}
        </HText>
        <HText weight="semibold" size={12} color={Palette.textSecondary}>
          MAD
        </HText>
      </View>
      {button('+', t('locations.booking.confirm.cautionPlus', { step: CAUTION_STEP }), value + CAUTION_STEP, false)}
    </View>
  );
}

/** Étape 4 : ticket graphite (voiture, dates, client — chaque bloc ramène à son étape), prix, acompte, caution, alertes, note. */
export function ConfirmStep({ draft, update, vehicle, customer, canSeePrices, breakdown, total, startISO, endISO, money, clientRentals, driversLabel, durationLabel, accessoryItems, accessoriesTotal, onGoTo }: Props) {
  const { t, language } = useLanguage();
  const [sheet, setSheet] = useState<'remise' | 'frais' | null>(null);
  const [note, setNote] = useState(!!draft.notes);
  const locale = language === 'ar' ? 'ar-MA' : 'fr-FR';
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
  const place = placeFor(draft) ?? t('locations.booking.dates.atAgency');
  const deposit = depositAmount(total, draft.acompteRatio);
  const depositLabel = (ratio: DepositRatio) => (ratio === 0 ? t('locations.booking.confirm.depositNone') : ratio === 1 ? t('locations.booking.confirm.depositAll') : `${Math.round(ratio * 100)} %`);

  return (
    <View style={{ gap: 14 }}>
      <View style={{ backgroundColor: Brand.graphite, borderRadius: 26, overflow: 'hidden' }}>
        <Pressable onPress={() => onGoTo('voiture')} accessibilityRole="button" accessibilityLabel={`${t('locations.booking.steps.voiture')} : ${displayName(vehicle)}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, paddingBottom: 12 }}>
          <VehicleImage vehicle={vehicle} width={96} height={64} radius={14} />
          <View style={{ flex: 1, gap: 6 }}>
            <HText font="display" weight="bold" size={18} color={Brand.white} numberOfLines={1}>
              {displayName(vehicle)}
            </HText>
            <CompactPlate plate={vehicle.immatriculation} />
          </View>
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: Brand.borderOnDark, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="pencil" size={14} color={Brand.white} />
          </View>
        </Pressable>
        <Dashed />
        <Pressable onPress={() => onGoTo('dates')} accessibilityRole="button" accessibilityLabel={`${t('locations.booking.steps.dates')} : ${day(startISO)} → ${day(endISO)}`} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <HText weight="semibold" size={11} track={0.08} color={Brand.mutedOnDark}>
              {t('locations.booking.dates.start')}
            </HText>
            <HText weight="bold" size={15} color={Brand.white}>
              {day(startISO)}
            </HText>
            <HText size={12} color={Brand.mutedOnDark} numberOfLines={2}>
              {`${draft.heureDepart} · ${place}`}
            </HText>
          </View>
          <View style={{ height: 26, borderRadius: 13, backgroundColor: Brand.borderOnDark, paddingHorizontal: 10, justifyContent: 'center' }}>
            <HText weight="bold" size={12} color={Brand.white}>
              {durationLabel}
            </HText>
          </View>
          <View style={{ flex: 1, gap: 2, alignItems: 'flex-end' }}>
            <HText weight="semibold" size={11} track={0.08} color={Brand.mutedOnDark}>
              {t('locations.booking.dates.end')}
            </HText>
            <HText weight="bold" size={15} color={Brand.white}>
              {day(endISO)}
            </HText>
            <HText size={12} color={Brand.mutedOnDark} numberOfLines={2} style={{ textAlign: 'right' }}>
              {`${draft.heureRetour} · ${place}`}
            </HText>
          </View>
        </Pressable>
        <Dashed />
        <Pressable onPress={() => onGoTo('client')} accessibilityRole="button" accessibilityLabel={`${t('locations.booking.steps.client')} : ${customer.nomComplet}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 14 }}>
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: Brand.orange, alignItems: 'center', justifyContent: 'center' }}>
            <HText weight="bold" size={12} color={Brand.white}>
              {initialsOf(customer.nomComplet)}
            </HText>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <HText weight="semibold" size={14} color={Brand.white} numberOfLines={1}>
              {customer.nomComplet}
            </HText>
            <HText size={12} color={Brand.mutedOnDark} numberOfLines={1}>
              {`${driversLabel} · ${t('locations.booking.confirm.clientRentals', { count: clientRentals })}`}
            </HText>
          </View>
          <Ionicons name={I18nManager.isRTL ? 'chevron-back' : 'chevron-forward'} size={14} color={Brand.mutedOnDark} />
        </Pressable>
      </View>

      <AccessoriesSection items={accessoryItems} selection={draft.accessories} onChange={(accessories) => update({ accessories })} days={breakdown.dureeJours} canSeePrices={canSeePrices} money={money} />

      {canSeePrices ? (
        <>
          <WhiteCard padding={16}>
            <View style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <HText size={14} color={Palette.textSecondary}>
                  {t('locations.booking.confirm.daysTimes', { count: breakdown.dureeJours, price: breakdown.prixJourApplique.toLocaleString('fr-FR') })}
                </HText>
                <HText weight="semibold" size={14}>
                  {money(breakdown.sousTotal)}
                </HText>
              </View>
              {accessoriesTotal > 0 ? (
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <HText size={14} color={Palette.textSecondary}>
                    {t('locations.booking.accessories.title')}
                  </HText>
                  <HText weight="semibold" size={14}>
                    {`+${money(accessoriesTotal)}`}
                  </HText>
                </View>
              ) : null}
              {draft.remise ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                    <Pressable onPress={() => setSheet('remise')} accessibilityRole="button" accessibilityLabel={t('locations.booking.confirm.editLine')} style={{ flexShrink: 1 }}>
                      <HText size={14} color={Palette.textSecondary} numberOfLines={1}>
                        {draft.remise.libelle || t('locations.booking.confirm.discount')}
                      </HText>
                    </Pressable>
                    <Pressable onPress={() => update({ remise: null })} accessibilityRole="button" accessibilityLabel={t('locations.booking.confirm.removeDiscount')} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                      <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: Palette.surface, alignItems: 'center', justifyContent: 'center' }}>
                        <Ionicons name="close" size={10} color={Palette.textSecondary} />
                      </View>
                    </Pressable>
                  </View>
                  <HText weight="semibold" size={14} color={Palette.success}>
                    {`−${money(draft.remise.montant)}`}
                  </HText>
                </View>
              ) : null}
              {draft.frais ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                    <Pressable onPress={() => setSheet('frais')} accessibilityRole="button" accessibilityLabel={t('locations.booking.confirm.editLine')} style={{ flexShrink: 1 }}>
                      <HText size={14} color={Palette.textSecondary} numberOfLines={1}>
                        {draft.frais.libelle || t('locations.booking.confirm.fees')}
                      </HText>
                    </Pressable>
                    <Pressable onPress={() => update({ frais: null })} accessibilityRole="button" accessibilityLabel={t('locations.booking.confirm.removeFees')} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                      <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: Palette.surface, alignItems: 'center', justifyContent: 'center' }}>
                        <Ionicons name="close" size={10} color={Palette.textSecondary} />
                      </View>
                    </Pressable>
                  </View>
                  <HText weight="semibold" size={14}>
                    {`+${money(draft.frais.montant)}`}
                  </HText>
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {!draft.remise ? (
                  <Pressable onPress={() => setSheet('remise')} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
                    <View style={{ height: 34, borderRadius: 17, borderWidth: 1, borderColor: Palette.border, backgroundColor: Palette.surface, paddingHorizontal: 12, justifyContent: 'center' }}>
                      <HText weight="semibold" size={12}>
                        {t('locations.booking.confirm.addDiscount')}
                      </HText>
                    </View>
                  </Pressable>
                ) : null}
                {!draft.frais ? (
                  <Pressable onPress={() => setSheet('frais')} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
                    <View style={{ height: 34, borderRadius: 17, borderWidth: 1, borderColor: Palette.border, backgroundColor: Palette.surface, paddingHorizontal: 12, justifyContent: 'center' }}>
                      <HText weight="semibold" size={12}>
                        {t('locations.booking.confirm.addFees')}
                      </HText>
                    </View>
                  </Pressable>
                ) : null}
              </View>
              <View style={{ height: 1, backgroundColor: Brand.listSeparator }} />
              <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
                <HText weight="bold" size={15}>
                  {t('locations.priceBreakdown.total')}
                </HText>
                <HText font="display" weight="bold" size={30} color={Palette.accentText}>
                  {money(total)}
                </HText>
              </View>
            </View>
          </WhiteCard>

          <Segmented
            label={`${t('locations.booking.confirm.deposit')} · ${draft.acompteRatio === 0 ? t('locations.booking.confirm.depositNone') : money(deposit)}`}
            value={String(draft.acompteRatio)}
            options={DEPOSIT_CHOICES.map((ratio) => ({ value: String(ratio), label: depositLabel(ratio) }))}
            onChange={(value) => update({ acompteRatio: Number(value) as DepositRatio })}
          />

          <View style={{ gap: 8 }}>
            <SmallLabel>{t('locations.booking.confirm.caution')}</SmallLabel>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
              <CautionStepper value={draft.caution} onChange={(caution) => update({ caution })} />
              <View style={{ width: 150 }}>
                <Segmented
                  label={t('locations.booking.confirm.cautionMode')}
                  value={draft.cautionMode}
                  options={[
                    { value: 'carte', label: t('locations.booking.confirm.card') },
                    { value: 'especes', label: t('locations.booking.confirm.cash') },
                  ]}
                  onChange={(cautionMode) => update({ cautionMode })}
                />
              </View>
            </View>
          </View>
        </>
      ) : (
        <WhiteCard padding={16}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: Palette.surface, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="lock-closed-outline" size={18} color={Brand.graphite} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <HText weight="semibold" size={14}>
                {t('locations.booking.confirm.employeeTitle')}
              </HText>
              <HText size={12} color={Palette.textSecondary}>
                {t('locations.booking.confirm.employeeBody')}
              </HText>
            </View>
          </View>
        </WhiteCard>
      )}

      <AlertLine vehicleId={vehicle.id} startISO={startISO} endISO={endISO} vehicle={vehicle} />

      {note ? (
        <TextField label={t('locations.booking.confirm.note')} value={draft.notes} onChangeText={(notes) => update({ notes })} multiline numberOfLines={3} className="min-h-20" />
      ) : (
        <Pressable onPress={() => setNote(true)} accessibilityRole="button" style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' }}>
          <View style={{ height: 36, borderRadius: 18, borderWidth: 1, borderColor: Palette.border, backgroundColor: Brand.white, paddingHorizontal: 14, justifyContent: 'center' }}>
            <HText weight="semibold" size={13}>
              {t('locations.booking.confirm.addNote')}
            </HText>
          </View>
        </Pressable>
      )}

      <PriceSheet
        mode={sheet}
        current={sheet === 'remise' ? draft.remise : sheet === 'frais' ? draft.frais : null}
        subtotal={breakdown.sousTotal}
        onClose={() => setSheet(null)}
        onSave={(mode, line) => {
          update(mode === 'remise' ? { remise: line } : { frais: line });
          setSheet(null);
        }}
      />
    </View>
  );
}
