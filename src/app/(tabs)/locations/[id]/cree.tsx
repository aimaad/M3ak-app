import { Ionicons } from '@expo/vector-icons';
import { getFixedT } from 'i18next';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, Modal, Pressable, ScrollView, Share, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Brand, Palette } from '@/constants/theme';
import { useAgencyDetails, useMyAgency } from '@/features/agency/hooks';
import { useCustomer } from '@/features/customers/hooks';
import { HText } from '@/features/dashboard/home-ui';
import { confirmationMessage, messageLanguage, whatsappLink } from '@/features/rentals/booking/confirmation-message';
import { plateNumberOf } from '@/features/rentals/booking/format';
import { useCancelRental, useRental } from '@/features/rentals/hooks';
import { Button } from '@/components/form';
import { computeJourney, type JourneyStepKey } from '@/features/rentals/journey';
import { displayName } from '@/features/vehicles/detail/names';
import { useVehicle } from '@/features/vehicles/hooks';
import { useLanguage } from '@/i18n/use-language';

/**
 * Retour à l'accueil depuis l'écran de succès. L'onglet « Locations » garde sa pile d'écrans quand on change d'onglet : sans la vider d'abord,
 * « Réservation créée » réapparaîtrait à chaque retour dans l'onglet Locations.
 */
function goHome() {
  if (router.canDismiss()) router.dismissAll();
  // Laisser la pile se vider avant de changer d'onglet : enchaîner les deux dans le même instant pouvait laisser l'écran figé.
  setTimeout(() => router.replace('/accueil'), 50);
}

/** Réservation créée : le résumé, les étapes qui restent (dans l'ordre réel du parcours guidé), et la confirmation au client. */
export default function ReservationCreeeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, language } = useLanguage();
  const locale = language === 'ar' ? 'ar-MA' : 'fr-FR';
  const rentalQuery = useRental(id);
  const rental = rentalQuery.data ?? null;
  const vehicleQuery = useVehicle(rental?.vehicleId);
  const customerQuery = useCustomer(rental?.customerId);
  const agencyId = useMyAgency().data?.agencyId;
  const agencyDetails = useAgencyDetails(agencyId);

  const cancelRental = useCancelRental();
  const [ask, setAsk] = useState<'leave' | 'cancel' | null>(null);
  const [cancelError, setCancelError] = useState(false);
  const pendingStatus = rental?.statut === 'en_attente_confirmation';

  // Quitter l'écran de succès : une réservation « en attente » bloque la voiture, on demande donc si on la garde.
  function leave() {
    if (pendingStatus) setAsk('leave');
    else goHome();
  }

  async function confirmCancel() {
    if (!rental) return;
    setCancelError(false);
    try {
      await cancelRental.mutateAsync(rental.id);
      setAsk(null);
      goHome();
    } catch {
      setCancelError(true);
      setAsk(null);
    }
  }

  // Le retour du téléphone mène à l'accueil : on ne revient jamais dans le formulaire.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (pendingStatus) setAsk('leave');
      else goHome();
      return true;
    });
    return () => subscription.remove();
  }, [pendingStatus]);

  if (!rental || !vehicleQuery.data || !customerQuery.data) {
    return (
      <View style={{ flex: 1, backgroundColor: Brand.graphite, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={Brand.white} />
      </View>
    );
  }

  const vehicle = vehicleQuery.data;
  const customer = customerQuery.data;
  const pending = rental.statut === 'en_attente_confirmation';
  const journey = computeJourney({ rentalStatus: rental.statut, departureOk: null, departureEnforced: true, contractStatus: null, inspectionDepartDone: false, inspectionRetourDone: false, retourAnalyzed: false, acomptePrevu: rental.acomptePrevu, acomptePaye: rental.acomptePaye, hasDeposit: true, depositOpen: true });
  // Ce qui est déjà fait à la création (confirmation d'une réservation confirmée, acompte demandé à zéro) n'est pas répété.
  const steps = journey.steps.filter((step) => !(step.key === 'confirmation' && !pending) && !(step.key === 'payment' && rental.acomptePrevu <= 0));
  const currentKey: JourneyStepKey = (journey.currentKey ?? steps[0]?.key ?? 'checks') as JourneyStepKey;
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
  const dayTime = (iso: string) => `${day(iso)} ${new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false })}`;

  // « Commencer » (ligne de l'étape en cours) et « Continuer » ouvrent le même endroit : le dossier de la réservation, à l'étape en cours.
  function openRental() {
    router.replace(`/locations/${rental!.id}`);
  }

  async function sendConfirmation() {
    const lang = messageLanguage(customer.languePreferee, language);
    const message = confirmationMessage({
      agencyName: agencyDetails.data?.nom ?? '',
      customerName: customer.nomComplet,
      numero: rental!.numero,
      vehicleName: displayName(vehicle),
      plateNumber: plateNumberOf(vehicle.immatriculation),
      start: rental!.dateDebutPrevue,
      end: rental!.dateFinPrevue,
      place: rental!.lieuDepart,
      pending,
      locale: lang === 'ar' ? 'ar-MA' : 'fr-FR',
      t: getFixedT(lang),
    });
    try {
      if (!customer.telephone) throw new Error('no_phone');
      await Linking.openURL(whatsappLink(customer.telephone, message));
    } catch {
      // Pas de numéro, ou WhatsApp absent : partage natif du même texte.
      await Share.share({ message }).catch(() => undefined);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: Brand.graphite }}>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right', 'bottom']}>
        <View style={{ paddingHorizontal: 20, paddingTop: 8, alignItems: 'flex-end' }}>
          <Pressable onPress={leave} accessibilityRole="button" accessibilityLabel={t('locations.booking.close')} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: Brand.surfaceOnDark, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={20} color={Brand.white} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 14 }}>
          <View style={{ alignItems: 'center', gap: 14, paddingHorizontal: 4, paddingTop: 4 }}>
            <View style={{ width: 96, height: 96, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ position: 'absolute', width: 96, height: 96, borderRadius: 48, backgroundColor: 'rgba(76,195,138,0.12)' }} />
              <View style={{ position: 'absolute', width: 68, height: 68, borderRadius: 34, backgroundColor: 'rgba(76,195,138,0.22)' }} />
              <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: pending ? Brand.warningOnDark : Brand.successOnDark, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={pending ? 'time-outline' : 'checkmark'} size={28} color={Brand.graphite} />
              </View>
            </View>
            <HText font="display" weight="bold" size={28} color={Brand.white} style={{ textAlign: 'center' }} accessibilityRole="header">
              {t(pending ? 'locations.booking.success.titlePending' : 'locations.booking.success.title')}
            </HText>
            <HText size={14} color={Brand.mutedOnDark} style={{ textAlign: 'center', lineHeight: 21 }}>
              {t('locations.booking.success.summary', { vehicle: displayName(vehicle), customer: customer.nomComplet, start: dayTime(rental.dateDebutPrevue), end: dayTime(rental.dateFinPrevue) })}
            </HText>
            <View style={{ height: 30, borderRadius: 15, backgroundColor: Brand.surfaceOnDark, borderWidth: 1, borderColor: Brand.strokeOnDark, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <HText weight="bold" size={12} color={Brand.white} track={0.06} style={{ writingDirection: 'ltr' }}>
                {t('locations.booking.success.number', { numero: rental.numero })}
              </HText>
              <HText size={12} color={Palette.textMuted}>
                ·
              </HText>
              <HText weight="bold" size={12} color={pending ? Brand.warningOnDark : Brand.successOnDark}>
                {t(pending ? 'locations.status.en_attente_confirmation' : 'locations.status.confirmee')}
              </HText>
            </View>
          </View>

          <View style={{ gap: 10, paddingTop: 12 }}>
            <HText weight="semibold" size={11} track={0.16} color={Brand.mutedOnDark}>
              {t('locations.booking.success.next')}
            </HText>
            <View style={{ backgroundColor: Brand.surfaceOnDark, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 6 }}>
              {steps.map((step, index) => {
                const first = step.key === currentKey;
                return (
                  <Pressable
                    key={step.key}
                    onPress={openRental}
                    disabled={!first}
                    accessibilityRole={first ? 'button' : undefined}
                    accessibilityLabel={first ? `${t('locations.booking.success.begin')} · ${t(`locations.booking.success.steps.${step.key}.title`)}` : undefined}
                    style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, borderBottomWidth: index < steps.length - 1 ? 1 : 0, borderBottomColor: Brand.borderOnDark }}>
                    <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: first ? Brand.orange : Brand.borderOnDark, alignItems: 'center', justifyContent: 'center' }}>
                      <HText weight="bold" size={13} color={first ? Brand.white : Brand.mutedOnDark}>
                        {String(index + 1)}
                      </HText>
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <HText weight="semibold" size={14} color={Brand.white}>
                        {t(`locations.booking.success.steps.${step.key}.title`)}
                      </HText>
                      <HText size={12} color={Brand.mutedOnDark}>
                        {t(`locations.booking.success.steps.${step.key}.sub`, { date: dayTime(rental.dateDebutPrevue) })}
                      </HText>
                    </View>
                    {first ? (
                      <HText weight="bold" size={13} color={Brand.orangeLight}>
                        {t('locations.booking.success.begin')}
                      </HText>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        </ScrollView>

        <View style={{ paddingHorizontal: 16, gap: 10, paddingBottom: 8 }}>
          <Pressable onPress={openRental} accessibilityRole="button" accessibilityLabel={`${t('locations.booking.success.continue')} ${t(`locations.booking.success.steps.${currentKey}.title`)}`} style={{ minHeight: 54, borderRadius: 27, backgroundColor: Brand.orange, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 }}>
            <HText weight="bold" size={15} color={Brand.white} numberOfLines={1}>
              {`${t('locations.booking.success.continue')} · ${t(`locations.booking.success.steps.${currentKey}.title`)}`}
            </HText>
          </Pressable>
          <Pressable onPress={sendConfirmation} accessibilityRole="button" accessibilityLabel={t('locations.booking.success.send')} style={{ minHeight: 54, borderRadius: 27, borderWidth: 1.5, borderColor: Brand.strokeOnDark, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 20 }}>
            <Ionicons name="logo-whatsapp" size={18} color={Brand.successOnDark} />
            <HText weight="semibold" size={15} color={Brand.white} numberOfLines={1}>
              {t('locations.booking.success.send')}
            </HText>
          </Pressable>
          <Pressable onPress={leave} accessibilityRole="button" style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
            <HText weight="semibold" size={14} color={Brand.mutedOnDark}>
              {t('locations.booking.success.home')}
            </HText>
          </Pressable>
          {cancelError ? (
            <HText weight="semibold" size={12} color={Brand.errorOnDark} style={{ textAlign: 'center' }} accessibilityRole="alert">
              {t('locations.booking.success.cancelFailed')}
            </HText>
          ) : null}
          <Pressable onPress={() => setAsk('cancel')} accessibilityRole="button" style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
            <HText weight="semibold" size={13} color={Brand.errorOnDark}>
              {t('locations.booking.success.cancel')}
            </HText>
          </Pressable>
        </View>
      </SafeAreaView>

      <Modal visible={ask !== null} transparent animationType="fade" onRequestClose={() => setAsk(null)}>
        <View style={{ flex: 1, backgroundColor: Palette.overlay, justifyContent: 'center', padding: 24 }}>
          <View style={{ backgroundColor: Brand.white, borderRadius: 24, padding: 20, gap: 12 }} accessibilityViewIsModal>
            <HText font="display" weight="bold" size={18} accessibilityRole="header">
              {t(ask === 'cancel' ? 'locations.booking.pending.cancelTitle' : 'locations.booking.success.leaveTitle')}
            </HText>
            <HText size={14} color={Palette.textSecondary}>
              {ask === 'cancel' ? t('locations.booking.pending.cancelBody', { vehicle: displayName(vehicle) }) : t('locations.booking.success.leaveBody')}
            </HText>
            {ask === 'leave' ? <Button label={t('locations.booking.success.leaveKeep')} onPress={() => { setAsk(null); goHome(); }} /> : null}
            <Button label={t(ask === 'leave' ? 'locations.booking.success.leaveCancel' : 'locations.booking.pending.cancelConfirm')} variant={ask === 'leave' ? 'secondary' : 'danger'} onPress={confirmCancel} loading={cancelRental.isPending} />
            <Button label={t(ask === 'leave' ? 'locations.booking.success.leaveStay' : 'locations.booking.pending.keep')} variant="link" onPress={() => setAsk(null)} />
          </View>
        </View>
      </Modal>
    </View>
  );
}
