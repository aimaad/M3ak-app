import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';

import { Button } from '@/components/button';
import { TextField } from '@/components/text-field';
import { ThemedText } from '@/components/themed-text';
import { useLanguage } from '@/i18n/use-language';

import { CustomerDocumentsSection } from './customer-documents-section';

import { useCreateDriver, useDrivers, useRemoveDriver } from './hooks';
import { isDriverFormValid, toDriverInput, validateDriverForm, type DriverFormValues } from './driver-validation';
import { Palette } from '@/constants/theme';

const EMPTY_VALUES: DriverFormValues = {
  prenom: '',
  nom: '',
  cinOuPasseport: '',
  numeroPermis: '',
  telephone: '',
};

export function DriverList({
  agencyId,
  customerId,
  canRemove,
}: {
  agencyId: string;
  customerId: string;
  canRemove: boolean;
}) {
  const { t } = useLanguage();
  const driversQuery = useDrivers(customerId);
  const createDriver = useCreateDriver(customerId);
  const removeDriver = useRemoveDriver(customerId);

  const [showForm, setShowForm] = useState(false);
  const [documentsOpenFor, setDocumentsOpenFor] = useState<string | null>(null);
  const [values, setValues] = useState<DriverFormValues>(EMPTY_VALUES);
  const [touched, setTouched] = useState(false);

  const errors = validateDriverForm(values);

  function update<K extends keyof DriverFormValues>(key: K, value: DriverFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function handleAdd() {
    setTouched(true);
    if (!isDriverFormValid(errors)) return;

    try {
      await createDriver.mutateAsync({ agencyId, input: toDriverInput(values) });
      setValues(EMPTY_VALUES);
      setTouched(false);
      setShowForm(false);
    } catch {
      Alert.alert(t('common.appName'), t('customer.driverAddError'));
    }
  }

  function handleRemove(driverId: string) {
    Alert.alert(t('customer.removeDriverConfirmTitle'), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('customer.removeDriver'),
        style: 'destructive',
        onPress: () => {
          removeDriver.mutate(driverId, {
            onError: () => Alert.alert(t('common.appName'), t('customer.driverRemoveError')),
          });
        },
      },
    ]);
  }

  return (
    <View className="gap-3">
      {driversQuery.isLoading ? (
        <ActivityIndicator color={Palette.primary} />
      ) : (driversQuery.data ?? []).length === 0 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 24, borderWidth: 1, borderColor: Palette.border, backgroundColor: '#FFFFFF', padding: 14 }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#B9B9B6', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="person-outline" size={19} color={Palette.textSecondary} />
          </View>
          <ThemedText type="small" themeColor="textSecondary" style={{ flex: 1 }}>{t('customer.noDrivers')}</ThemedText>
          {!showForm ? (
            <Pressable onPress={() => setShowForm(true)} accessibilityRole="button" style={{ minHeight: 40, borderRadius: 20, paddingHorizontal: 14, backgroundColor: '#212528', justifyContent: 'center' }}>
              <ThemedText type="smallBold" style={{ color: '#FFFFFF' }}>{`+ ${t('customer.addDriverShort')}`}</ThemedText>
            </Pressable>
          ) : null}
        </View>
      ) : (
        (driversQuery.data ?? []).map((driver) => (
          <View key={driver.id} className="gap-3 rounded-2xl border border-border bg-card px-4 py-3">
            <View className="flex-row items-center justify-between">
              <View className="flex-1">
                <ThemedText type="smallBold">{driver.nomComplet}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {[driver.telephone, driver.numeroPermis].filter(Boolean).join(' · ') || '—'}
                </ThemedText>
              </View>
              <View className="items-end gap-1">
                <Pressable
                  onPress={() => setDocumentsOpenFor((prev) => (prev === driver.id ? null : driver.id))}
                  hitSlop={8}
                >
                  <ThemedText type="small" themeColor="primary">
                    {documentsOpenFor === driver.id ? t('customer.driverDocumentsHide') : t('customer.driverDocuments')}
                  </ThemedText>
                </Pressable>
                {canRemove ? (
                  <Pressable onPress={() => handleRemove(driver.id)} hitSlop={8}>
                    <ThemedText type="small" style={{ color: Palette.textSecondary }}>
                      {t('customer.removeDriver')}
                    </ThemedText>
                  </Pressable>
                ) : null}
              </View>
            </View>
            {documentsOpenFor === driver.id ? (
              <CustomerDocumentsSection
                agencyId={agencyId}
                owner={{ kind: 'driver', id: driver.id }}
                canDelete={canRemove}
                title={t('customer.driverDocumentsTitle', { name: driver.nomComplet })}
              />
            ) : null}
          </View>
        ))
      )}

      {showForm ? (
        <View className="gap-2 rounded-2xl border border-border bg-card p-4">
          <TextField
            label={t('customer.fields.prenom')}
            value={values.prenom}
            onChangeText={(v) => update('prenom', v)}
            error={touched && errors.prenom ? t(`customer.form.errors.${errors.prenom}`) : undefined}
          />
          <TextField
            label={t('customer.fields.nom')}
            value={values.nom}
            onChangeText={(v) => update('nom', v)}
            error={touched && errors.nom ? t(`customer.form.errors.${errors.nom}`) : undefined}
          />
          <TextField
            label={t('customer.fields.telephone')}
            value={values.telephone}
            onChangeText={(v) => update('telephone', v)}
            keyboardType="phone-pad"
          />
          <TextField
            label={t('customer.fields.cin')}
            value={values.cinOuPasseport}
            onChangeText={(v) => update('cinOuPasseport', v)}
          />
          <TextField
            label={t('customer.fields.permis')}
            value={values.numeroPermis}
            onChangeText={(v) => update('numeroPermis', v)}
          />
          <View className="flex-row gap-2">
            <Button label={t('common.cancel')} variant="secondary" size="sm" onPress={() => setShowForm(false)} style={{ flex: 1 }} />
            <Button
              label={createDriver.isPending ? t('customer.form.saving') : t('customer.addDriver')}
              size="sm"
              onPress={handleAdd}
              disabled={createDriver.isPending}
              loading={createDriver.isPending}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      ) : (driversQuery.data ?? []).length === 0 ? null : (
        <Pressable
          onPress={() => setShowForm(true)}
          className="items-center rounded-2xl border border-border bg-card px-4 py-3"
        >
          <ThemedText type="small" themeColor="primary">
            {`+ ${t('customer.addDriver')}`}
          </ThemedText>
        </Pressable>
      )}
    </View>
  );
}
