import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Ionicons } from '@expo/vector-icons';

import { ThemedText } from '@/components/themed-text';
import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { useMyAgency } from '@/features/agency/hooks';
import { useDeparturePolicy } from '@/features/rentals/hooks';
import { useLanguage } from '@/i18n/use-language';

import {
  entriesAreValid,
  entriesFromPending,
  entriesToPending,
  isEmptyEntry,
  licenceGaps,
  newEntryKey,
  reconcilePermisNumber,
  type PendingEntry,
} from './creation';
import { EMPTY_DOCUMENT_FORM, validateDocumentForm } from './documents';
import { joinPhone, splitPhone } from './form/categories';
import { DateField, Field, SectionCard, StickySave, TypeSegmented, TypeSheet } from './form/form-ui';
import { PendingDocCard } from './form/pending-doc-card';
import { DuplicateCustomerCard } from './duplicate-customer-card';
import { findDuplicateMatches } from './duplicates';
import { EMPTY_CREATION_DRAFT, type CustomerCreationDraft } from './licence-ocr';
import { DOCUMENT_TYPES } from './types';
import type { Customer, CustomerInput, PendingDocument } from './types';
import { fullNameOf, isFormValid, toCustomerInput, validateCustomerForm, type CustomerFormValues } from './validation';

type CustomerFormProps = {
  /** « create » : documents joints à la création (après scan ou à la main) ; « edit » : les documents se gèrent depuis la fiche. */
  mode: 'create' | 'edit';
  initialValues?: CustomerFormValues;
  /** Brouillon issu du scan du permis (création uniquement). */
  draft?: CustomerCreationDraft;
  existingCustomerId?: string;
  allCustomers?: Customer[];
  submitLabel: string;
  submittingLabel: string;
  isSubmitting: boolean;
  submitError?: string | null;
  onSubmit: (input: CustomerInput, pendingDocuments: PendingDocument[]) => void;
};

export const EMPTY_CUSTOMER_VALUES: CustomerFormValues = {
  prenom: '',
  nom: '',
  cinOuPasseport: '',
  numeroPermis: '',
  telephone: '',
  telephoneSecondaire: '',
  email: '',
  adresse: '',
  ville: '',
  pays: 'Maroc',
  dateNaissance: '',
  languePreferee: null,
  typeClient: 'particulier',
  raisonSociale: '',
  ice: '',
};

export function CustomerForm({
  mode,
  initialValues,
  draft = EMPTY_CREATION_DRAFT,
  existingCustomerId,
  allCustomers = [],
  submitLabel,
  submittingLabel,
  isSubmitting,
  submitError,
  onSubmit,
}: CustomerFormProps) {
  const { t } = useLanguage();
  const agencyQuery = useMyAgency();
  const [values, setValues] = useState<CustomerFormValues>(() => ({
    ...(initialValues ?? EMPTY_CUSTOMER_VALUES),
    ...draft.values,
  }));
  const [entries, setEntries] = useState<PendingEntry[]>(() => {
    const initial = entriesFromPending(draft.pendingDocuments);
    // Création : la ligne « permis » est toujours là, à remplir (obligatoire pour un particulier).
    return mode === 'create' && !initial.some((entry) => entry.values.type === 'permis')
      ? [{ key: newEntryKey(), localUri: null, values: { ...EMPTY_DOCUMENT_FORM, type: 'permis' as const } }, ...initial]
      : initial;
  });
  const [touched, setTouched] = useState(false);

  const errors = validateCustomerForm(values);
  const showErrors = touched;
  const isEntreprise = values.typeClient === 'entreprise';
  const uncertain = new Set<string>(draft.uncertainFields);

  const permisReference = entries.find((entry) => entry.values.type === 'permis')?.values.reference ?? '';
  const fullName = fullNameOf(values);
  const duplicates = useMemo(
    () =>
      findDuplicateMatches(
        allCustomers,
        {
          telephone: values.telephone,
          cinOuPasseport: values.cinOuPasseport,
          numeroPermis: values.numeroPermis || permisReference,
          nomComplet: fullName,
          dateNaissance: values.dateNaissance,
        },
        existingCustomerId
      ),
    [allCustomers, values.telephone, values.cinOuPasseport, values.numeroPermis, permisReference, fullName, values.dateNaissance, existingCustomerId]
  );

  function update<K extends keyof CustomerFormValues>(key: K, value: CustomerFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  const verify = (key: keyof CustomerFormValues) => (uncertain.has(key) ? t('customer.ocr.verifyField') : undefined);

  function updateEntry(key: string, patch: Partial<PendingEntry>) {
    setEntries((prev) => prev.map((entry) => (entry.key === key ? { ...entry, ...patch } : entry)));
  }

  const [sheetOpen, setSheetOpen] = useState(false);
  /** Types proposés : ceux qui ne sont pas déjà ajoutés (« autre document » reste toujours possible). */
  const addableTypes = DOCUMENT_TYPES.filter((type) => type === 'autre' || !entries.some((entry) => entry.values.type === type));
  function addEntry(type: (typeof DOCUMENT_TYPES)[number]) {
    setEntries((prev) => [...prev, { key: newEntryKey(), localUri: null, values: { ...EMPTY_DOCUMENT_FORM, type } }]);
    setSheetOpen(false);
  }

  // Le propriétaire décide si le permis est obligatoire à la création d'un client (oui par défaut).
  const policyQuery = useDeparturePolicy(agencyQuery.data?.agencyId);
  const licenceRequired = mode === 'create' && !isEntreprise && (policyQuery.data?.requireLicenceAtCustomer ?? true);
  const gaps = licenceRequired ? licenceGaps(entries, values.numeroPermis) : [];

  function handleSubmit() {
    setTouched(true);
    if (!isFormValid(errors) || !entriesAreValid(entries) || gaps.length > 0) return;
    const kept = licenceRequired ? entries : entries.filter((entry) => !isEmptyEntry(entry));
    const reconciled = reconcilePermisNumber(toCustomerInput(values), entriesToPending(kept));
    onSubmit(reconciled.input, reconciled.documents);
  }

  const entryBadge = entries.length > 0 ? String(entries.length) : undefined;
  const err = (code: string | undefined) => (showErrors && code ? t(`customer.form.errors.${code}`) : undefined);
  const phone = splitPhone(values.telephone);

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ gap: 14, paddingHorizontal: 20, paddingBottom: 130 }} keyboardShouldPersistTaps="handled">
        <HText size={13} color={Palette.textSecondary}>
          {t('customer.formUi.requiredPre')}<HText weight="bold" size={13} color="#CA531D">{' * '}</HText>{t('customer.formUi.requiredPost')}
        </HText>

        <TypeSegmented value={values.typeClient} onChange={(ct) => update('typeClient', ct)} labels={{ particulier: t('customer.type.particulier'), entreprise: t('customer.type.entreprise') }} />

        {draft.fromOcr ? (
          <View className="gap-1 rounded-2xl px-4 py-3" style={{ backgroundColor: Palette.primarySoft }}>
            <ThemedText type="smallBold" style={{ color: Brand.graphite }}>{t('customer.ocr.bannerTitle')}</ThemedText>
            <ThemedText type="small" style={{ color: Brand.graphite }}>{t('customer.ocr.bannerBody')}</ThemedText>
            {draft.fromCache ? <ThemedText type="small" style={{ color: Brand.graphite }}>{t('ocr.fromCache')}</ThemedText> : null}
          </View>
        ) : null}

        {(draft.warnings ?? []).map((code) => (
          <View key={code} className="rounded-2xl px-4 py-3" style={{ backgroundColor: code === 'licence_expiring' ? Palette.primarySoft : Palette.warningSoft }}>
            <ThemedText type="small" style={{ color: code === 'licence_expiring' ? Brand.graphite : Palette.warning }}>{t(`customer.ocr.checks.${code}`)}</ThemedText>
          </View>
        ))}

        <DuplicateCustomerCard matches={duplicates} />

        <SectionCard index={1} title={t('customer.sections.general')}>
          {isEntreprise ? (
            <>
              <Field label={t('customer.fields.raisonSociale')} required value={values.raisonSociale} onChangeText={(v) => update('raisonSociale', v)} error={err(errors.raisonSociale)} />
              <Field label={t('customer.fields.ice')} value={values.ice} onChangeText={(v) => update('ice', v)} mono />
            </>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Field flex label={t('customer.fields.prenom')} required value={values.prenom} onChangeText={(v) => update('prenom', v)} placeholder={t('customer.fields.prenom')} error={err(errors.prenom)} warning={verify('prenom')} />
            <Field flex label={t('customer.fields.nom')} required value={values.nom} onChangeText={(v) => update('nom', v)} placeholder={t('customer.fields.nom')} error={err(errors.nom)} warning={verify('nom')} />
          </View>
          <Field label={t('customer.fields.telephone')} required value={phone.rest} prefix={phone.foreign ? undefined : '+212'} onChangeText={(v) => update('telephone', joinPhone(v))} keyboardType="phone-pad" mono placeholder="6 XX XX XX XX" error={err(errors.telephone)} />
        </SectionCard>

        {mode === 'create' ? (
          <SectionCard index={2} title={t('customer.sections.documents')} badge={entryBadge}>
            {licenceRequired ? (
              <View style={{ flexDirection: 'row', gap: 10, borderRadius: 16, padding: 12, backgroundColor: '#FFF3EB', borderWidth: 1, borderColor: '#EC7A45' }}>
                <Ionicons name="alert-circle-outline" size={18} color="#A8431A" style={{ marginTop: 1 }} />
                <HText size={12} color="#A8431A" style={{ flex: 1 }}>{t('customer.documentsManager.licenceHint')}</HText>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Field flex label={t('customer.fields.permis')} required={licenceRequired} value={values.numeroPermis} onChangeText={(v) => update('numeroPermis', v)} autoCapitalize="characters" mono placeholder="20/000000" warning={verify('numeroPermis')} />
              <Field flex label={t('customer.formUi.cinPassport')} value={values.cinOuPasseport} onChangeText={(v) => update('cinOuPasseport', v)} autoCapitalize="characters" mono placeholder="AB123456" />
            </View>

            {entries.map((entry) => (
              <PendingDocCard
                key={entry.key} entry={entry} errors={showErrors ? validateDocumentForm(entry.values) : {}}
                uncertain={entry.values.type === 'permis' ? draft.uncertainDocumentFields : []} required={licenceRequired && entry.values.type === 'permis'}
                onValues={(next) => updateEntry(entry.key, { values: next })} onRecto={(uri) => updateEntry(entry.key, { localUri: uri })} onVerso={(uri) => updateEntry(entry.key, { localUriVerso: uri })}
                onRemove={() => setEntries((prev) => prev.filter((e) => e.key !== entry.key))}
              />
            ))}

            {showErrors && gaps.length > 0 ? (
              <View className="gap-1 rounded-2xl px-4 py-3" style={{ backgroundColor: '#FFF3EB' }}>
                {gaps.map((gap) => <ThemedText key={gap} type="small" style={{ color: '#A8431A' }}>{t(`customer.documentsManager.licenceRequired.${gap}`)}</ThemedText>)}
              </View>
            ) : null}

            <Pressable onPress={() => setSheetOpen(true)} accessibilityRole="button" style={{ minHeight: 54, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#B9B9B6', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <Ionicons name="add" size={20} color={Brand.graphite} />
              <HText weight="bold" size={14} color={Brand.graphite}>{t('customer.documentsManager.addButton')}</HText>
            </Pressable>
          </SectionCard>
        ) : (
          <SectionCard index={2} title={t('customer.sections.identifiers')}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Field flex label={t('customer.fields.cin')} value={values.cinOuPasseport} onChangeText={(v) => update('cinOuPasseport', v)} autoCapitalize="characters" mono />
              <Field flex label={t('customer.fields.permis')} value={values.numeroPermis} onChangeText={(v) => update('numeroPermis', v)} autoCapitalize="characters" mono />
            </View>
          </SectionCard>
        )}

        <SectionCard index={3} title={t('customer.sections.coordonnees')} subtitle={t('customer.formUi.optionalSection')} collapsible>
          <Field label={t('customer.fields.telephoneSecondaire')} value={values.telephoneSecondaire} onChangeText={(v) => update('telephoneSecondaire', v)} keyboardType="phone-pad" mono placeholder="+212 ..." />
          <Field label={t('customer.fields.email')} value={values.email} onChangeText={(v) => update('email', v)} keyboardType="email-address" autoCapitalize="none" placeholder="nom@exemple.com" error={err(errors.email)} />
          <DateField label={t('customer.fields.dateNaissance')} value={values.dateNaissance} onChange={(v) => update('dateNaissance', v)} placeholder={t('customer.formUi.datePlaceholder')} error={err(errors.dateNaissance)} warning={verify('dateNaissance')} />
          <Field label={t('customer.fields.adresse')} value={values.adresse} onChangeText={(v) => update('adresse', v)} placeholder={t('customer.formUi.addressPlaceholder')} />
          <Field label={t('customer.fields.ville')} value={values.ville} onChangeText={(v) => update('ville', v)} />
          <Field label={t('customer.fields.pays')} value={values.pays} onChangeText={(v) => update('pays', v)} />
        </SectionCard>

        {mode === 'create' ? (
          <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 4 }}>
            <Ionicons name="information-circle-outline" size={16} color={Palette.textSecondary} style={{ marginTop: 1 }} />
            <HText size={12} color={Palette.textSecondary} style={{ flex: 1 }}>{t('customer.afterCreateHint')}</HText>
          </View>
        ) : null}

        {submitError ? <ThemedText type="small" style={{ color: '#A8431A' }}>{submitError}</ThemedText> : null}
      </ScrollView>

      <StickySave label={isSubmitting ? submittingLabel : submitLabel} loading={isSubmitting} disabled={isSubmitting} onPress={handleSubmit} />
      <TypeSheet visible={sheetOpen} title={t('customer.formUi.addSheetTitle')} options={addableTypes.map((type) => ({ key: type, label: t(`customer.documentTypes.${type}`) }))} onPick={(key) => addEntry(key as (typeof DOCUMENT_TYPES)[number])} onClose={() => setSheetOpen(false)} />
    </View>
  );
}
