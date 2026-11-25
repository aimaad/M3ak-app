import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/form';
import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { searchCustomers } from '@/features/customers/search';
import type { Customer } from '@/features/customers/types';
import { useLanguage } from '@/i18n/use-language';

import { RentalDriversEditor } from '../rental-drivers-editor';
import type { RentalDriversSelection } from '../rental-drivers';
import type { Rental } from '../types';
import { customerBadge, recentCustomerIds, type CustomerBadge } from './customer-badges';
import { licenceExpiresDuring, licenceStatus } from './licence';
import { SearchBox } from './ui';

type Props = {
  customers: Customer[];
  rentals: Pick<Rental, 'customerId' | 'statut' | 'createdAt'>[];
  departureDay: string;
  endDay: string;
  selectedId: string | null;
  onSelect: (customer: Customer) => void;
  drivers: RentalDriversSelection;
  onDrivers: (drivers: RentalDriversSelection) => void;
  maxAdditional?: number;
  /** Politique de l'agence : avertir si le permis expire avant le retour. */
  requireLicenceUntilEnd: boolean;
  onScan: () => void;
  onCreate: () => void;
  identityMissing: boolean;
  onCompleteCustomer: () => void;
};

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('');

function BadgePill({ badge }: { badge: CustomerBadge }) {
  const { t } = useLanguage();
  const tone = badge.kind === 'licence_expired' ? { bg: Brand.errorFieldFill, ink: Palette.error } : badge.kind === 'licence_unknown' ? { bg: Palette.warningSoft, ink: Palette.warning } : badge.kind === 'loyal' || badge.kind === 'rentals' ? { bg: Palette.successSoft, ink: Palette.success } : { bg: Palette.surface, ink: Palette.textSecondary };
  const label = badge.kind === 'rentals' ? t('locations.booking.client.badges.rentals', { count: badge.count }) : t(`locations.booking.client.badges.${badge.kind}`);
  return (
    <View style={{ borderRadius: 7, backgroundColor: tone.bg, paddingHorizontal: 7, paddingVertical: 4 }}>
      <HText weight="bold" size={11} color={tone.ink} numberOfLines={1}>
        {label}
      </HText>
    </View>
  );
}

/** Feuille du bas : l'éditeur de conducteurs existant (conducteur principal, conducteurs supplémentaires). */
function DriversSheet({ open, onClose, customer, value, onChange, maxAdditional }: { open: boolean; onClose: () => void; customer: Customer; value: RentalDriversSelection; onChange: (value: RentalDriversSelection) => void; maxAdditional?: number }) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: Palette.overlay, justifyContent: 'flex-end' }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" accessibilityLabel={t('locations.booking.close')} />
        <View style={{ maxHeight: '88%', backgroundColor: Palette.surface, borderTopStartRadius: 28, borderTopEndRadius: 28, paddingTop: 16, paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom, 16) }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 12 }}>
            <HText font="display" weight="bold" size={18} accessibilityRole="header">
              {t('locations.drivers.sectionTitle')}
            </HText>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 16 }}>
            <RentalDriversEditor customer={customer} value={value} onChange={onChange} maxAdditional={maxAdditional} />
          </ScrollView>
          <Button label={t('locations.booking.client.done')} onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

/** Étape 3 : recherche, scan de CIN, nouveau client, clients récents avec pastilles, et conducteur (inclus ici). */
export function ClientStep({ customers, rentals, departureDay, endDay, selectedId, onSelect, drivers, onDrivers, maxAdditional, requireLicenceUntilEnd, onScan, onCreate, identityMissing, onCompleteCustomer }: Props) {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [sheet, setSheet] = useState(false);
  const active = useMemo(() => customers.filter((customer) => !customer.archivedAt), [customers]);
  const searching = query.trim().length > 0;
  const list = useMemo(() => {
    if (searching) return searchCustomers(active, query).slice(0, 8);
    const ids = recentCustomerIds(rentals as never, 5);
    const byId = new Map(active.map((customer) => [customer.id, customer]));
    const recent = ids.map((id) => byId.get(id)).filter((customer): customer is Customer => !!customer);
    // Le client déjà choisi (par exemple tout juste créé) reste visible même s'il n'a encore jamais loué.
    const selected = selectedId ? byId.get(selectedId) : undefined;
    return selected && !recent.some((customer) => customer.id === selected.id) ? [selected, ...recent] : recent;
  }, [searching, query, active, rentals, selectedId]);

  const selected = active.find((customer) => customer.id === selectedId) ?? null;
  const licence = selected ? licenceStatus(selected.documents, departureDay) : null;
  const driverCount = (drivers.principal ? 1 : 0) + drivers.additional.length;
  const clientDrives = drivers.principal === null;

  return (
    <View style={{ gap: 14 }}>
      <SearchBox value={query} onChangeText={setQuery} placeholder={t('locations.booking.client.search')} active autoFocus={false} />

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Pressable onPress={onScan} accessibilityRole="button" accessibilityLabel={t('locations.booking.client.scan')} style={{ flex: 1, minHeight: 64, borderRadius: 18, backgroundColor: Brand.graphite, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 }}>
          <View style={{ width: 32, height: 32, borderRadius: 11, backgroundColor: Brand.orangeDeep, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="scan-outline" size={18} color={Brand.orangeLight} />
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <HText weight="bold" size={13} color={Brand.white} numberOfLines={1}>
              {t('locations.booking.client.scan')}
            </HText>
            <HText size={11} color={Brand.mutedOnDark} numberOfLines={1}>
              {t('locations.booking.client.scanSub')}
            </HText>
          </View>
        </Pressable>
        <Pressable onPress={onCreate} accessibilityRole="button" accessibilityLabel={t('locations.booking.client.create')} style={{ flex: 1, minHeight: 64, borderRadius: 18, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 }}>
          <View style={{ width: 32, height: 32, borderRadius: 11, backgroundColor: Palette.surface, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="person-add-outline" size={18} color={Brand.graphite} />
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <HText weight="bold" size={13} numberOfLines={1}>
              {t('locations.booking.client.create')}
            </HText>
            <HText size={11} color={Palette.textSecondary} numberOfLines={1}>
              {t('locations.booking.client.createSub')}
            </HText>
          </View>
        </Pressable>
      </View>

      <HText weight="semibold" size={11} track={0.16} color={Palette.textSecondary}>
        {t(searching ? 'locations.booking.client.results' : 'locations.booking.client.recent')}
      </HText>

      <View style={{ borderRadius: 20, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, overflow: 'hidden' }}>
        {list.length === 0 ? (
          <View style={{ padding: 18 }}>
            <HText size={14} color={Palette.textSecondary}>
              {t(searching ? 'locations.booking.client.noResult' : 'locations.booking.client.noRecent')}
            </HText>
          </View>
        ) : (
          list.map((customer, index) => {
            const on = selectedId === customer.id;
            const badge = customerBadge(customer, rentals.filter((rental) => rental.customerId === customer.id), departureDay);
            return (
              <Pressable key={customer.id} onPress={() => onSelect(customer)} accessibilityRole="radio" accessibilityState={{ checked: on, selected: on }} accessibilityLabel={`${customer.nomComplet}`} style={{ minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: on ? Brand.suggestFill : Brand.white, borderBottomWidth: index < list.length - 1 ? 1 : 0, borderBottomColor: Brand.listSeparator }}>
                <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: on ? Brand.orange : Brand.lockedFill, alignItems: 'center', justifyContent: 'center' }}>
                  <HText weight="bold" size={13} color={on ? Brand.white : Palette.textPrimary}>
                    {initials(customer.nomComplet)}
                  </HText>
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                  <HText weight="semibold" size={15} numberOfLines={1}>
                    {customer.nomComplet}
                  </HText>
                  <HText size={12} color={Palette.textSecondary} numberOfLines={1} style={{ writingDirection: 'ltr', textAlign: 'left' }}>
                    {customer.telephone ?? ''}
                  </HText>
                </View>
                <BadgePill badge={badge} />
                <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: on ? 2 : 1.5, borderColor: on ? Brand.orange : '#C9CDCE', alignItems: 'center', justifyContent: 'center' }}>
                  {on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: Brand.orange }} /> : null}
                </View>
              </Pressable>
            );
          })
        )}
      </View>

      {selected && identityMissing ? (
        <View style={{ borderRadius: 16, backgroundColor: Palette.errorSoft, padding: 14, gap: 8 }}>
          <HText weight="bold" size={14} color={Palette.error}>
            {t('locations.wizard.identityRequiredTitle')}
          </HText>
          <HText size={13} color={Palette.error}>
            {t('locations.wizard.identityRequiredBody', { name: selected.nomComplet })}
          </HText>
          <Button label={t('locations.wizard.completeCustomer')} onPress={onCompleteCustomer} variant="secondary" />
        </View>
      ) : null}

      {selected && licence ? (
        <View style={{ borderRadius: 20, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, padding: 14, gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <HText weight="semibold" size={14}>
                {clientDrives ? t('locations.booking.client.drivesHimself', { name: selected.prenom ?? selected.nomComplet.split(' ')[0] }) : t('locations.booking.client.otherDriver')}
              </HText>
              {clientDrives ? (
                <HText weight="semibold" size={12} color={licence.status === 'valid' ? Palette.success : licence.status === 'expired' ? Palette.error : Palette.warning}>
                  {licence.status === 'valid' ? t('locations.booking.client.licenceValid', { year: licence.expiresAt.slice(0, 4) }) : licence.status === 'expired' ? t('locations.booking.client.licenceExpired', { date: licence.expiresAt }) : t('locations.booking.client.licenceUnknown')}
                </HText>
              ) : (
                <HText size={12} color={Palette.textSecondary}>
                  {drivers.principal?.nomComplet ?? ''}
                </HText>
              )}
              {clientDrives && requireLicenceUntilEnd && licenceExpiresDuring(licence, departureDay, endDay) ? (
                <HText weight="semibold" size={12} color={Palette.warning}>
                  {t('locations.booking.client.licenceExpiresDuring')}
                </HText>
              ) : null}
            </View>
            <Switch
              value={clientDrives}
              onValueChange={(value) => {
                if (value) onDrivers({ ...drivers, principal: null });
                else setSheet(true);
              }}
              accessibilityLabel={t('locations.booking.client.drivesToggle')}
              trackColor={{ true: Brand.orange, false: Palette.surfaceAlt }}
              thumbColor={Brand.white}
            />
          </View>
          {clientDrives && licence.status === 'expired' ? (
            <HText weight="semibold" size={12} color={Palette.error}>
              {t('locations.booking.client.licenceBlocked')}
            </HText>
          ) : null}
          <Pressable onPress={() => setSheet(true)} accessibilityRole="button" accessibilityLabel={t('locations.booking.client.addDriver')} style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' }}>
            <View style={{ height: 36, borderRadius: 18, borderWidth: 1, borderColor: Palette.border, backgroundColor: Palette.surface, paddingHorizontal: 14, justifyContent: 'center' }}>
              <HText weight="semibold" size={13}>
                {driverCount > 0 ? t('locations.booking.client.editDrivers', { count: driverCount }) : t('locations.booking.client.addDriver')}
              </HText>
            </View>
          </Pressable>
        </View>
      ) : null}

      {selected ? <DriversSheet open={sheet} onClose={() => setSheet(false)} customer={selected} value={drivers} onChange={onDrivers} maxAdditional={maxAdditional} /> : null}
    </View>
  );
}
