import { router, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, BackHandler, Modal, Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/form';
import { ThemedView } from '@/components/themed-view';
import { Brand, Palette } from '@/constants/theme';
import { useMyAgency } from '@/features/agency/hooks';
import { customerHasIdentity } from '@/features/customers/documents';
import { useCustomers, useOwnerDocuments } from '@/features/customers/hooks';
import type { Customer } from '@/features/customers/types';
import { HText } from '@/features/dashboard/home-ui';
import { outOfStockKey, RENTAL_CONFLICT_ERROR } from '@/features/rentals/api';
import { bookedDates, reassignProposals, vehicleAvailability } from '@/features/rentals/availability';
import { ClientStep } from '@/features/rentals/booking/client-step';
import { accessoriesTotal, useRentableAccessories, useRentalAccessories, withQuantity } from '@/features/rentals/accessories';
import { equipmentName } from '@/features/return/flow';
import { ConfirmStep } from '@/features/rentals/booking/confirm-step';
import { DatesStep } from '@/features/rentals/booking/dates-step';
import { fetchVehicleSlot, slotToDraft } from '@/features/rentals/booking/next-slot';
import { addDays, dayAvailability, localDay } from '@/features/rentals/booking/day-availability';
import {
  BOOKING_STEPS,
  canSaveAsPending,
  DEFAULT_CAUTION,
  DEFAULT_DEPARTURE_HOUR,
  datesProblem,
  depositAmount,
  departureHourFrom,
  initialDraft,
  localTime,
  placeFor,
  toISO,
  type BookingDraft,
  type BookingStep,
} from '@/features/rentals/booking/draft';
import { plateNumberOf, rangeLabel } from '@/features/rentals/booking/format';
import { licenceStatus } from '@/features/rentals/booking/licence';
import { recommendVehicle } from '@/features/rentals/booking/recommend';
import { BookingBar, BookingHeader, RecapChips } from '@/features/rentals/booking/ui';
import { VehicleStep, type VehicleChoice } from '@/features/rentals/booking/vehicle-step';
import { useCreateRental, useDeparturePolicy, useRental, useRentalAdditionalDrivers, useRentals, useSaveRentalDrivers } from '@/features/rentals/hooks';
import { candidateFromDriver } from '@/features/customers/driver-candidates';
import { computeDurationDays, computeRentalPrice } from '@/features/rentals/pricing';
import { rentalDriversErrorKey } from '@/features/rentals/rental-drivers';
import { validateRentalForm } from '@/features/rentals/validation';
import { useAmountRights } from '@/features/agency/amount-rights';
import { displayName } from '@/features/vehicles/detail/names';
import { useVehicles } from '@/features/vehicles/hooks';
import type { Vehicle } from '@/features/vehicles/types';
import { useLanguage } from '@/i18n/use-language';
import { safeBack } from '@/lib/navigation';

const SCROLL_SPACE = 150;
const money = (value: number) => `${Math.round(value).toLocaleString('fr-FR')} MAD`;

/** Nouvelle réservation en 4 étapes : Dates · Voiture · Client (conducteur inclus) · Confirmer (prix, acompte, caution inclus). */
export default function NouvelleReservationScreen() {
  const { t, language } = useLanguage();
  const locale = language === 'ar' ? 'ar-MA' : 'fr-FR';
  const navigation = useNavigation();
  const agencyQuery = useMyAgency();
  const showPrices = useAmountRights().canSee;
  const vehiclesQuery = useVehicles();
  const customersQuery = useCustomers();
  const rentalsQuery = useRentals();
  const policyQuery = useDeparturePolicy(agencyQuery.data?.agencyId);
  const createRental = useCreateRental();
  const saveDrivers = useSaveRentalDrivers();

  // Venu des Disponibilités de l'accueil : ?vehicleId=…&date=AAAA-MM-JJ ouvre l'étape 1 avec la date, et la voiture est déjà choisie à l'étape 2.
  const params = useLocalSearchParams<{ vehicleId?: string; date?: string; endDate?: string; customerId?: string; fromRental?: string }>();
  const [today] = useState(() => new Date());
  const [draft, setDraft] = useState<BookingDraft>(() => ({ ...initialDraft({ date: params.date, endDate: params.endDate }, today), vehicleId: params.vehicleId ?? null, customerId: params.customerId ?? null }));
  const update = useCallback((patch: Partial<BookingDraft>) => setDraft((current) => ({ ...current, ...patch })), []);
  const [step, setStep] = useState<BookingStep>('dates');
  const [month, setMonth] = useState(() => `${(draft.start ?? localDay(today)).slice(0, 7)}-01`);
  const [deliveryFee, setDeliveryFee] = useState('');
  const [submitting, setSubmitting] = useState<'en_attente_confirmation' | 'confirmee' | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const allowLeave = useRef(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [vehicleTouched, setVehicleTouched] = useState(false);

  const vehicles = useMemo(() => vehiclesQuery.data ?? [], [vehiclesQuery.data]);
  const customers = useMemo(() => customersQuery.data ?? [], [customersQuery.data]);
  const rentals = useMemo(() => rentalsQuery.data ?? [], [rentalsQuery.data]);
  const ready = vehiclesQuery.isSuccess && rentalsQuery.isSuccess;

  // « Lui donner une autre voiture » : tout ce que le client avait déjà donné pour la location précédente est repris.
  const prevRental = useRental(params.fromRental).data ?? null;
  const prevDrivers = useRentalAdditionalDrivers(params.fromRental);
  const prevAccessories = useRentalAccessories(params.fromRental);
  const prefilledFromPrev = useRef(false);

  // ---- Période et voitures libres
  const problem = datesProblem(draft);
  const startISO = problem === null && draft.start ? toISO(draft.start, draft.heureDepart) : null;
  const endISO = problem === null && draft.end ? toISO(draft.end, draft.heureRetour) : null;
  const availability = useMemo(
    () => (startISO && endISO && ready ? vehicleAvailability(vehicles, rentals, { start: startISO, end: endISO }) : null),
    [startISO, endISO, ready, vehicles, rentals]
  );
  const freeCount = availability?.available.length ?? null;
  const explicitId = draft.vehicleId && availability?.available.some((v) => v.id === draft.vehicleId) ? draft.vehicleId : null;
  const lostVehicle = draft.vehicleId && availability && !explicitId ? (vehicles.find((v) => v.id === draft.vehicleId && !v.archivedAt) ?? null) : null;

  const monthEnd = addDays(localDay(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1)), -1);
  const levels = useMemo(() => {
    if (!ready) return {};
    return Object.fromEntries(Object.entries(dayAvailability(vehicles, rentals, month, monthEnd)).map(([day, info]) => [day, info.level]));
  }, [ready, vehicles, rentals, month, monthEnd]);

  // Aucune voiture libre : la date libre la plus proche (60 jours devant).
  const nextFree = useMemo(() => {
    if (!ready || freeCount !== 0 || !draft.start) return null;
    const from = addDays(draft.start, 1);
    const window = dayAvailability(vehicles, rentals, from, addDays(from, 60));
    return Object.entries(window).find(([, info]) => info.free > 0)?.[0] ?? null;
  }, [ready, freeCount, draft.start, vehicles, rentals]);

  // Voiture déjà choisie (fiche véhicule, chat, accueil) : ses jours pris sont barrés dans le calendrier.
  const pickedVehicle = draft.vehicleId ? (vehicles.find((v) => v.id === draft.vehicleId && !v.archivedAt) ?? null) : null;
  const taken = useMemo(() => {
    if (!pickedVehicle || !ready) return null;
    const days = new Set(bookedDates(rentals.filter((rental) => rental.vehicleId === pickedVehicle.id)));
    return days.size > 0 ? { vehicle: displayName(pickedVehicle), days } : null;
  }, [pickedVehicle, ready, rentals]);

  // Réservations « à réaffecter » qui bloquent une voiture : les voitures libres proposées à leur place.
  const reassign = useMemo(() => {
    if (!startISO || !endISO || !ready) return {};
    const map = reassignProposals(vehicles, rentals, { start: startISO, end: endISO });
    return Object.fromEntries([...map.entries()].map(([vehicleId, entries]) => [vehicleId, [...new Set(entries.flatMap((entry) => entry.proposals.map((proposal) => displayName(proposal))))]]));
  }, [startISO, endISO, ready, vehicles, rentals]);

  // « Décaler mes dates » : prochain créneau libre de la même durée, accessoires choisis compris (calculé par la base).
  const [shiftingId, setShiftingId] = useState<string | null>(null);
  async function shiftDates(target: Vehicle) {
    if (!startISO || !endISO) return;
    setShiftingId(target.id);
    try {
      const info = await fetchVehicleSlot(target.id, startISO, endISO, draft.accessories);
      if (!info.nextSlot) {
        Alert.alert(t('common.appName'), t('locations.booking.vehicle.shiftNone'));
        return;
      }
      const next = slotToDraft(info.nextSlot);
      update({ ...next, quick: null, vehicleId: target.id });
      setVehicleTouched(true);
      setMonth(`${next.start.slice(0, 7)}-01`);
      Alert.alert(t('common.appName'), t('locations.booking.vehicle.shifted', { range: rangeLabel(next.start, next.end, locale) }));
    } catch {
      Alert.alert(t('common.appName'), t('locations.booking.vehicle.shiftError'));
    } finally {
      setShiftingId(null);
    }
  }

  const durationDays = startISO && endISO ? computeDurationDays(startISO, endISO) : 0;
  const durationLabel = durationDays > 0 ? t('locations.booking.days', { count: durationDays }) : null;

  // ---- Voitures proposées, prix de la période (propriétaire et responsable seulement) et voiture conseillée
  const choices: VehicleChoice[] = useMemo(() => {
    if (!availability || !startISO || !endISO) return [];
    return availability.available.map((v) => {
      if (!showPrices) return { vehicle: v, total: null, perDay: null };
      const price = computeRentalPrice(startISO, endISO, { prixJour: v.prixJour, prixSemaine: v.prixSemaine, prixMois: v.prixMois }, 0, 0);
      return { vehicle: v, total: price.total, perDay: v.prixJour };
    });
  }, [availability, startISO, endISO, showPrices]);

  const recommendation = useMemo(() => (availability ? recommendVehicle(availability.available, rentals, vehicles) : null), [availability, rentals, vehicles]);

  // Voiture choisie : celle de l'utilisateur (ou venue de l'accueil) si elle est encore libre ; à l'étape 2, tant que rien n'a été
  // choisi, la voiture conseillée est présélectionnée (elle est enregistrée au « Continuer »).
  const hasPick = !!draft.vehicleId && vehicles.some((v) => v.id === draft.vehicleId);
  const preselectedId = !explicitId && !hasPick && !vehicleTouched && step === 'voiture' ? (recommendation?.vehicleId ?? null) : null;
  const currentVehicleId = explicitId ?? preselectedId;
  const vehicle = currentVehicleId ? (vehicles.find((v) => v.id === currentVehicleId) ?? null) : null;

  // ---- Client, conducteur, pièces
  const customer = customers.find((c) => c.id === draft.customerId && !c.archivedAt) ?? null;
  const customerDocuments = useOwnerDocuments(customer ? { kind: 'customer', id: customer.id } : undefined);
  const identityMissing = !!policyQuery.data?.requireIdAtRental && !!customer && customerDocuments.isSuccess && !customerHasIdentity({ cinOuPasseport: customer.cinOuPasseport, documents: customerDocuments.data });
  const departureDay = draft.start ?? localDay(today);
  const licenceExpired = !!customer && draft.drivers.principal === null && licenceStatus(customer.documents, departureDay).status === 'expired';
  const driverCount = (draft.drivers.principal ? 1 : 0) + draft.drivers.additional.length;
  const driversLabel = driverCount === 0 ? t('locations.booking.client.drivesLabel') : t('locations.booking.client.driversCount', { count: driverCount });
  const clientRentals = customer ? rentals.filter((rental) => rental.customerId === customer.id && rental.statut === 'terminee').length : 0;

  // ---- Client créé ou scanné depuis cet écran : à notre retour, il est sélectionné.
  const knownCustomers = useRef<Set<string> | null>(null);
  function openCustomerCreation(path: '/clients/nouveau/scan' | '/clients/nouveau/formulaire') {
    knownCustomers.current = new Set(customers.map((c) => c.id));
    router.push(path);
  }
  useFocusEffect(
    useCallback(() => {
      const known = knownCustomers.current;
      if (!known) return;
      knownCustomers.current = null;
      customersQuery.refetch().then((result) => {
        const created = (result.data ?? []).filter((c) => !known.has(c.id) && !c.archivedAt).sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))[0];
        if (created) update({ customerId: created.id, drivers: { principal: null, additional: [] } });
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  // ---- Prix
  const breakdown = useMemo(() => {
    if (!vehicle || !startISO || !endISO) return null;
    return computeRentalPrice(startISO, endISO, { prixJour: vehicle.prixJour, prixSemaine: vehicle.prixSemaine, prixMois: vehicle.prixMois }, showPrices ? (draft.frais?.montant ?? 0) : 0, showPrices ? (draft.remise?.montant ?? 0) : 0);
  }, [vehicle, startISO, endISO, draft.frais, draft.remise, showPrices]);
  // Accessoires loués : le propriétaire voit le prix ; l'employé choisit sans en voir un seul (le serveur calcule et fige le prix).
  const accessoryQuery = useRentableAccessories(agencyQuery.data?.agencyId, startISO, endISO);
  const accessoryItems = useMemo(() => accessoryQuery.data ?? [], [accessoryQuery.data]);
  const accessoriesSum = showPrices ? accessoriesTotal(accessoryItems, draft.accessories, breakdown?.dureeJours ?? 0) : 0;
  const total = (breakdown?.total ?? 0) + accessoriesSum;

  // ---- Navigation entre étapes
  const stepIndex = BOOKING_STEPS.indexOf(step);
  const goTo = useCallback((target: BookingStep) => {
    setStep(target);
    setSubmitError(null);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, []);
  const goBack = useCallback(() => {
    if (stepIndex > 0) goTo(BOOKING_STEPS[stepIndex - 1]);
    else safeBack();
  }, [stepIndex, goTo]);

  // Venu de l'accueil ou du planning avec la voiture ET la période (voiture libre sur toute la période) : on saute « Dates » et « Voiture »
  // et on arrive directement au client. Les deux choix restent modifiables depuis le résumé du bas.
  const skippedToClient = useRef(false);
  useEffect(() => {
    if (skippedToClient.current || !params.vehicleId || !params.date || !params.endDate || params.fromRental || !availability) return;
    skippedToClient.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (explicitId) goTo('client');
  }, [params.vehicleId, params.date, params.endDate, params.fromRental, availability, explicitId, goTo]);

  useEffect(() => {
    if (!params.fromRental || prefilledFromPrev.current || !prevRental || !prevDrivers.isSuccess || !prevAccessories.isSuccess || !customersQuery.isSuccess) return;
    prefilledFromPrev.current = true;
    const accessories: Record<string, number> = {};
    for (const line of prevAccessories.data ?? []) if (line.quantity > 0) accessories[line.key] = line.quantity;
    const today = localDay(new Date());
    update({
      customerId: prevRental.customerId,
      drivers: { principal: null, additional: (prevDrivers.data ?? []).map((d) => candidateFromDriver(d, customersQuery.data ?? [])) },
      accessories,
      caution: prevRental.cautionMontant > 0 ? prevRental.cautionMontant : DEFAULT_CAUTION,
      cautionMode: prevRental.cautionMode ?? 'carte',
      heureDepart: params.date === today ? departureHourFrom(new Date()) : DEFAULT_DEPARTURE_HOUR,
      heureRetour: localTime(prevRental.dateFinPrevue),
    });
    // Les dates sont connues (aujourd'hui → date voulue par le client) : on passe directement au choix de la voiture.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (params.date && params.endDate) goTo('voiture');
    // Préremplissage unique, une fois les données de la location précédente chargées.
  }, [params.fromRental, params.date, params.endDate, prevRental, prevDrivers.isSuccess, prevDrivers.data, prevAccessories.isSuccess, prevAccessories.data, customersQuery.isSuccess, customersQuery.data, update, goTo]);

  // Le bouton « retour » du téléphone recule d'une étape ; il ne quitte que depuis la première.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stepIndex > 0 && !submitting) {
        goTo(BOOKING_STEPS[stepIndex - 1]);
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [stepIndex, submitting, goTo]);

  // Quitter en cours de route (flèche, geste, bouton fermer) : une confirmation, jamais une réservation créée sans qu'on l'ait demandé.
  useEffect(() => {
    const stack = navigation as unknown as { addListener: (name: 'beforeRemove', callback: (event: { preventDefault: () => void }) => void) => () => void };
    return stack.addListener('beforeRemove', (event) => {
      if (allowLeave.current) return;
      event.preventDefault();
      setLeaveOpen(true);
    });
  }, [navigation]);

  const pendingPossible = canSaveAsPending({ ...draft }) && !!vehicle && !!customer;

  // ---- Création
  async function submit(statutInitial: 'en_attente_confirmation' | 'confirmee') {
    if (!agencyQuery.data || !vehicle || !customer || !startISO || !endISO) return;
    const frais = showPrices ? draft.frais : null;
    const remise = showPrices ? draft.remise : null;
    const errors = validateRentalForm(
      { vehicleId: vehicle.id, customerId: customer.id, driverId: null, dateDebutPrevue: startISO, dateFinPrevue: endISO, lieuDepart: '', lieuRetour: '', fraisSupplementaires: String(frais?.montant ?? 0), remiseMontant: String(remise?.montant ?? 0), acomptePrevu: '0', cautionMontant: String(draft.caution), notes: draft.notes },
      false
    );
    if (Object.keys(errors).length > 0) {
      setSubmitError(t('locations.form.createError'));
      return;
    }
    setSubmitting(statutInitial);
    setSubmitError(null);
    try {
      const place = placeFor(draft);
      // Accessoires : seules les quantités partent ; la réservation et ses accessoires sont créés ensemble, ou pas du tout (stock vérifié par le serveur).
      const chosen = accessoryItems.filter((item) => (draft.accessories[item.key] ?? 0) > 0);
      const rental = await createRental.mutateAsync({
        agencyId: agencyQuery.data.agencyId,
        accessories: Object.fromEntries(chosen.map((item) => [item.key, draft.accessories[item.key]])),
        input: {
          vehicleId: vehicle.id,
          customerId: customer.id,
          driverId: null,
          branchDepartId: null,
          branchRetourId: null,
          lieuDepart: place,
          lieuRetour: place,
          dateDebutPrevue: startISO,
          dateFinPrevue: endISO,
          fraisSupplementaires: frais?.montant ?? 0,
          remiseMontant: remise?.montant ?? 0,
          remiseLibelle: remise?.libelle || null,
          fraisLibelle: frais?.libelle || null,
          acomptePrevu: showPrices ? depositAmount(total, draft.acompteRatio) : 0,
          cautionMontant: draft.caution,
          cautionMode: draft.cautionMode,
          notes: draft.notes.trim() || null,
          statutInitial,
        },
      });
      // Les conducteurs sont enregistrés juste après la réservation, d'un seul bloc.
      if (draft.drivers.principal || draft.drivers.additional.length > 0) {
        try {
          await saveDrivers.mutateAsync({ agencyId: agencyQuery.data.agencyId, customerId: customer.id, rentalId: rental.id, selection: draft.drivers });
        } catch (driversError) {
          setSubmitError(t(rentalDriversErrorKey(driversError)));
        }
      }
      allowLeave.current = true;
      router.replace({ pathname: '/locations/[id]/cree', params: { id: rental.id } });
    } catch (error) {
      const message = (error as { message?: string } | null)?.message ?? '';
      const soldOutKey = outOfStockKey(error);
      if (soldOutKey) {
        // Rien n'a été créé : on dit quel accessoire manque et on propose de le retirer ou de changer les dates.
        void accessoryQuery.refetch();
        const item = accessoryItems.find((candidate) => candidate.key === soldOutKey);
        const name = item ? equipmentName(item, t) : soldOutKey;
        Alert.alert(t('locations.booking.accessories.soldOutTitle', { name }), t('locations.booking.accessories.soldOutBody', { name }), [
          { text: t('locations.booking.accessories.soldOutRemove', { name }), onPress: () => update({ accessories: withQuantity(draft.accessories, soldOutKey, 0, null) }) },
          { text: t('locations.booking.accessories.soldOutDates'), onPress: () => goTo('dates') },
          { text: t('common.cancel'), style: 'cancel' },
        ]);
        return;
      }
      setSubmitError(
        message === RENTAL_CONFLICT_ERROR
          ? t('locations.form.errors.conflict')
          : message.includes('amounts_edit_not_allowed') || message.includes('rental_pricing_manager_only')
            ? t('locations.booking.errors.pricingManagerOnly')
            : message.includes('customer_blocked')
              ? t('locations.booking.errors.customerBlocked')
              : message.includes('customer_id_required')
                ? t('locations.wizard.identityRequiredBody', { name: customer.nomComplet })
                : t('locations.form.createError')
      );
    } finally {
      setSubmitting(null);
    }
  }

  async function savePendingFromLeave() {
    setLeaveOpen(false);
    await submit('en_attente_confirmation');
  }

  function abandon() {
    allowLeave.current = true;
    setLeaveOpen(false);
    safeBack();
  }

  // ---- Barre du bas : résumé du choix, bouton, et la raison quand il est désactivé
  const rangeText = draft.start && draft.end ? `${rangeLabel(draft.start, draft.end, locale)}${durationLabel ? ` · ${durationLabel}` : ''}` : t('locations.booking.dates.pickDay');
  const recap = [
    ...(stepIndex >= 1 && draft.start && draft.end ? [{ key: 'dates', label: `${rangeLabel(draft.start, draft.end, locale)}${durationDays ? ` · ${t('locations.booking.daysShort', { count: durationDays })}` : ''}`, onPress: () => goTo('dates') }] : []),
    ...(stepIndex >= 2 && vehicle ? [{ key: 'voiture', label: `${displayName(vehicle)} · ${plateNumberOf(vehicle.immatriculation)}`, onPress: () => goTo('voiture') }] : []),
  ];

  function selectVehicle(selected: Vehicle) {
    setVehicleTouched(true);
    update({ vehicleId: selected.id });
  }

  function selectCustomer(selected: Customer) {
    update({ customerId: selected.id, drivers: { principal: null, additional: [] } });
  }

  const datesReason = problem === 'order' ? t('locations.booking.dates.order') : problem === 'pick_end' ? t('locations.booking.dates.pickEnd') : t('locations.booking.dates.pickStart');
  const clientReason = !customer ? t('locations.booking.client.pickClient') : identityMissing ? t('locations.wizard.identityRequiredTitle') : licenceExpired ? t('locations.booking.client.licenceBlocked') : undefined;

  let bar: React.ReactNode = null;
  if (step === 'dates') {
    const none = freeCount === 0;
    bar = (
      <BookingBar
        title={freeCount === null ? t('locations.booking.dates.checking') : none ? t('locations.booking.dates.noneFree') : t('locations.booking.freeCount', { count: freeCount })}
        subtitle={rangeText}
        dot={freeCount === null ? undefined : none ? 'none' : 'ok'}
        actionLabel={t('locations.booking.dates.seeCars')}
        onAction={() => goTo('voiture')}
        disabled={problem !== null || freeCount === null || none}
        disabledReason={problem !== null ? datesReason : none ? t('locations.booking.dates.noneFreeHelp') : undefined}
      />
    );
  } else if (step === 'voiture') {
    bar = (
      <BookingBar
        title={vehicle ? displayName(vehicle) : t('locations.booking.vehicle.pick')}
        subtitle={vehicle ? `${t('locations.booking.vehicle.plateNumber', { number: plateNumberOf(vehicle.immatriculation) })} · ${durationLabel ?? ''}${showPrices && breakdown ? ` · ${money(breakdown.total)}` : ''}` : undefined}
        actionLabel={t('locations.booking.continue')}
        onAction={() => {
          if (vehicle) update({ vehicleId: vehicle.id });
          goTo('client');
        }}
        disabled={!vehicle}
        disabledReason={t('locations.booking.vehicle.pickReason')}
      />
    );
  } else if (step === 'client') {
    bar = (
      <BookingBar
        title={customer?.nomComplet ?? t('locations.booking.client.none')}
        subtitle={customer ? driversLabel : undefined}
        actionLabel={t('locations.booking.continue')}
        onAction={() => goTo('confirmer')}
        disabled={!customer || identityMissing || licenceExpired}
        disabledReason={clientReason}
      />
    );
  }

  const content =
    step === 'dates' ? (
      <DatesStep
        draft={draft}
        update={update}
        levels={levels}
        month={month}
        onMonthChange={setMonth}
        canSeePrices={showPrices}
        deliveryFee={deliveryFee}
        onDeliveryFee={(value) => {
          setDeliveryFee(value);
          const amount = Math.round(Number(value.replace(',', '.')));
          update({ frais: Number.isFinite(amount) && amount > 0 ? { montant: amount, libelle: t('locations.booking.sheet.suggestions.delivery') } : null });
        }}
        durationLabel={durationLabel}
        today={today}
        taken={taken}
        suggestion={nextFree ? { label: new Date(`${nextFree}T12:00:00`).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' }), onPick: () => { update({ start: nextFree, end: addDays(nextFree, 1), quick: null }); setMonth(`${nextFree.slice(0, 7)}-01`); } } : null}
      />
    ) : step === 'voiture' ? (
      <VehicleStep
        free={choices}
        unavailable={availability?.unavailable ?? []}
        selectedId={vehicle?.id ?? null}
        recommendedId={recommendation?.vehicleId ?? null}
        recommendationScope={recommendation?.scope ?? 'all'}
        onSelect={selectVehicle}
        money={money}
        formatDay={(iso) => new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
        pickedBecameUnavailable={lostVehicle ? displayName(lostVehicle) : null}
        reassign={reassign}
        onShift={(target) => void shiftDates(target)}
        shiftingId={shiftingId}
      />
    ) : step === 'client' ? (
      <ClientStep
        customers={customers}
        rentals={rentals}
        departureDay={departureDay}
        endDay={draft.end ?? departureDay}
        selectedId={customer?.id ?? null}
        onSelect={selectCustomer}
        drivers={draft.drivers}
        onDrivers={(drivers) => update({ drivers })}
        maxAdditional={policyQuery.data?.maxAdditionalDrivers}
        requireLicenceUntilEnd={!!policyQuery.data?.requireLicenceValidUntilEnd}
        onScan={() => openCustomerCreation('/clients/nouveau/scan')}
        onCreate={() => openCustomerCreation('/clients/nouveau/formulaire')}
        identityMissing={identityMissing}
        onCompleteCustomer={() => customer && router.push(`/clients/${customer.id}/modifier`)}
      />
    ) : vehicle && customer && breakdown && startISO && endISO ? (
      <ConfirmStep draft={draft} update={update} vehicle={vehicle} customer={customer} canSeePrices={showPrices} breakdown={breakdown} total={total} startISO={startISO} endISO={endISO} money={money} clientRentals={clientRentals} driversLabel={driversLabel} durationLabel={durationLabel ?? ''} accessoryItems={accessoryItems} accessoriesTotal={accessoriesSum} onGoTo={goTo} />
    ) : null;

  return (
    <ThemedView style={{ flex: 1, backgroundColor: Palette.surface }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right']}>
        <BookingHeader step={step} onLeave={() => safeBack()} onBack={goBack} onGoTo={goTo} />
        <View style={{ height: 14 }} />
        <RecapChips chips={recap} />
        {params.fromRental && prevRental ? (
          <View style={{ marginHorizontal: 20, marginTop: 10, borderRadius: 16, padding: 12, backgroundColor: '#FFF3EB', borderWidth: 1, borderColor: '#EC7A45' }}>
            <HText weight="semibold" size={13} color="#A8431A">{t('locations.wizard.fromPrevious', { name: customers.find((c) => c.id === prevRental.customerId)?.nomComplet ?? '', numero: prevRental.numero })}</HText>
          </View>
        ) : null}
        <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: step === 'confirmer' ? 190 : SCROLL_SPACE, gap: 16 }}>
          {content}
          {submitError ? (
            <HText weight="semibold" size={13} color={Palette.error} accessibilityRole="alert">
              {submitError}
            </HText>
          ) : null}
        </ScrollView>
        {bar}
        {step === 'confirmer' ? (
          <View style={{ position: 'absolute', start: 0, end: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24, backgroundColor: 'rgba(246,246,245,0.96)', borderTopWidth: 1, borderTopColor: Palette.border, gap: 4 }}>
            <Button label={showPrices ? t('locations.booking.confirm.create', { total: money(total) }) : t('locations.booking.confirm.createNoPrice')} icon="checkmark" onPress={() => submit('confirmee')} loading={submitting === 'confirmee'} disabled={submitting !== null || !vehicle || !customer} />
            <Button label={t('locations.booking.confirm.savePending')} variant="link" onPress={() => submit('en_attente_confirmation')} loading={submitting === 'en_attente_confirmation'} disabled={submitting !== null || !vehicle || !customer} />
          </View>
        ) : null}
      </SafeAreaView>

      <Modal visible={leaveOpen} transparent animationType="fade" onRequestClose={() => setLeaveOpen(false)}>
        <View style={{ flex: 1, backgroundColor: Palette.overlay, justifyContent: 'center', padding: 24 }}>
          <View style={{ backgroundColor: Brand.white, borderRadius: 24, padding: 20, gap: 12 }} accessibilityViewIsModal>
            <HText font="display" weight="bold" size={18} accessibilityRole="header">
              {t('locations.booking.leave.title')}
            </HText>
            <HText size={14} color={Palette.textSecondary}>
              {t(pendingPossible ? 'locations.booking.leave.body' : 'locations.booking.leave.bodyNoSave')}
            </HText>
            {pendingPossible ? <Button label={t('locations.booking.confirm.savePending')} onPress={savePendingFromLeave} /> : null}
            <Button label={t('locations.booking.leave.continue')} variant="secondary" onPress={() => setLeaveOpen(false)} />
            <Pressable onPress={abandon} accessibilityRole="button" style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
              <HText weight="bold" size={15} color={Palette.error}>
                {t('locations.booking.leave.abandon')}
              </HText>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ThemedView>
  );
}
