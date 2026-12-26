import { Ionicons } from '@expo/vector-icons';
import { Redirect, router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Brand, Palette } from '@/constants/theme';
import { Field } from '@/features/customers/form/form-ui';
import { HText } from '@/features/dashboard/home-ui';
import { BlackButton, Card, Section as TitledSection } from '@/features/profile/profile-ui';
import { SettingsPage, SwitchRow } from '@/features/profile/settings-ui';
import { AGENCY_ASSETS_BUCKET } from '@/features/agency/api';
import { useAgencyDetails, useMyAgency } from '@/features/agency/hooks';
import {
  AGENCY_HEADER_LINES,
  CLIENT_FIELD_KEYS,
  defaultOptions,
  LIMITS_OPTIONS,
  SECTION_KEYS,
  templateFromOptions,
  type ClientFieldKey,
  type ContractOptions,
  type SectionKey,
} from '@/features/contracts/contract-options';
import { generateBlankContractPdf, generateContractPdf } from '@/features/contracts/contract-pdf';
import { sampleContract } from '@/features/contracts/sample-contract';
import { loadImageForPdf } from '@/features/storage/api';
import { useContractTemplate, useRemoveContractTemplate, useSaveContractOptions } from '@/features/contracts/template-hooks';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { useLanguage } from '@/i18n/use-language';
import { safeBack } from '@/lib/navigation';


/** Bouton rond gris (action secondaire). */
function Btn({ label, onPress, icon, disabled, loading }: { label: string; onPress: () => void; icon?: keyof typeof Ionicons.glyphMap; disabled?: boolean; loading?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled || loading} accessibilityRole="button" style={{ minHeight: 48, borderRadius: 24, backgroundColor: '#F0F0EE', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 16, opacity: disabled ? 0.45 : 1 }}>
      {loading ? <ActivityIndicator color={Brand.graphite} /> : icon ? <Ionicons name={icon} size={17} color={Brand.graphite} /> : null}
      <HText weight="bold" size={14} color={Brand.graphite}>{label}</HText>
    </Pressable>
  );
}

function Section({ number, title, children }: { number: number; title: string; children: React.ReactNode }) {
  return (
    <TitledSection title={`${number}. ${title}`}>
      <Card>{children}</Card>
    </TitledSection>
  );
}

/** Ligne d'un élément ajouté (numéro légal, champ en plus) avec une corbeille grise. */
function ItemRow({ text, onRemove, label }: { text: string; onRemove: () => void; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 16, backgroundColor: '#F4F4F2', paddingHorizontal: 14, minHeight: 48 }}>
      <HText size={14} color={Brand.graphite} style={{ flex: 1 }}>{text}</HText>
      <Pressable accessibilityLabel={label} hitSlop={8} onPress={onRemove}>
        <Ionicons name="trash-outline" size={20} color={Palette.textSecondary} />
      </Pressable>
    </View>
  );
}

/** Attend les réglages de l'agence (ou ceux de M3ak) avant d'ouvrir l'écran. */
export default function ReglagesContratScreen() {
  const { t } = useLanguage();
  const agencyQuery = useMyAgency();
  const stored = useContractTemplate(agencyQuery.data?.agencyId);

  if (agencyQuery.data && agencyQuery.data.role !== 'owner') return <Redirect href="/entreprise" />;
  if (agencyQuery.isLoading || stored.isLoading || !agencyQuery.data) {
    return (
      <SettingsPage title={t('contractTemplate.simple.title')}>
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={Palette.primary} />
        </View>
      </SettingsPage>
    );
  }
  return <Settings agencyId={agencyQuery.data.agencyId} agencyName={agencyQuery.data.agencyName} initial={stored.data?.options ?? defaultOptions()} />;
}

function Settings({ agencyId, agencyName, initial }: { agencyId: string; agencyName: string; initial: ContractOptions }) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const detailsQuery = useAgencyDetails(agencyId);
  const save = useSaveContractOptions(agencyId);
  const remove = useRemoveContractTemplate(agencyId);

  const [options, setOptions] = useState<ContractOptions>(initial);
  const [dirty, setDirty] = useState(false);
  const [newField, setNewField] = useState('');
  const [newNumber, setNewNumber] = useState({ label: '', value: '' });
  const [openCondition, setOpenCondition] = useState<number | null>(null);
  const [showFranchise, setShowFranchise] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function change(update: (current: ContractOptions) => ContractOptions) {
    setOptions(update);
    setDirty(true);
  }
  const setClientField = (key: ClientFieldKey, value: boolean) => change((o) => ({ ...o, clientFields: { ...o.clientFields, [key]: value } }));
  const setSection = (key: SectionKey, value: boolean) => change((o) => ({ ...o, sections: { ...o.sections, [key]: value } }));

  function addExtraField() {
    const name = newField.trim();
    if (!name) return;
    if (options.extraFields.length >= LIMITS_OPTIONS.extraFields) {
      Alert.alert(t('common.appName'), t('contractTemplate.simple.extraLimit'));
      return;
    }
    change((o) => ({ ...o, extraFields: [...o.extraFields, name.slice(0, LIMITS_OPTIONS.label)] }));
    setNewField('');
  }

  function addLegalNumber() {
    const label = newNumber.label.trim();
    const value = newNumber.value.trim();
    if (!label || !value) return;
    if (options.legal.extra.length >= LIMITS_OPTIONS.extraNumbers) {
      Alert.alert(t('common.appName'), t('contractTemplate.simple.numberLimit'));
      return;
    }
    change((o) => ({ ...o, legal: { ...o.legal, extra: [...o.legal.extra, { label, value }] } }));
    setNewNumber({ label: '', value: '' });
  }

  function updateCondition(index: number, patch: Partial<ContractOptions['conditions'][number]>) {
    change((o) => ({ ...o, conditions: o.conditions.map((condition, i) => (i === index ? { ...condition, ...patch } : condition)) }));
  }

  function removeCondition(index: number) {
    Alert.alert(t('contractTemplate.simple.removeConditionTitle'), t('contractTemplate.simple.removeConditionBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('contractTemplate.simple.remove'),
        style: 'destructive',
        onPress: () => {
          change((o) => ({ ...o, conditions: o.conditions.filter((_, i) => i !== index) }));
          setOpenCondition(null);
        },
      },
    ]);
  }

  function addCondition() {
    if (options.conditions.length >= LIMITS_OPTIONS.conditions) return;
    change((o) => ({ ...o, conditions: [...o.conditions, { titleFr: '', textFr: '', titleAr: '', textAr: '' }] }));
    setOpenCondition(options.conditions.length);
  }

  async function runPreview(kind: 'example' | 'blank') {
    setPreviewing(true);
    try {
      const details = detailsQuery.data;
      const agency = { nom: details?.nom ?? agencyName, raisonSociale: details?.raisonSociale, adresse: details?.adresse, ville: details?.ville, telephone: details?.telephone, email: details?.email };
      const template = templateFromOptions(options, AGENCY_HEADER_LINES);
      const logoDataUri = await loadImageForPdf(AGENCY_ASSETS_BUCKET, details?.logoUrl).catch(() => null);
      const uri =
        kind === 'blank'
          ? await generateBlankContractPdf(agency, template, logoDataUri)
          : await generateContractPdf(sampleContract(), agency, { logoDataUri }, template, { kmDepart: 12000, carburantDepart: 100 });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
    } catch {
      Alert.alert(t('common.appName'), t('contract.pdfError'));
    } finally {
      setPreviewing(false);
    }
  }

  function handlePreview() {
    Alert.alert(t('contractTemplate.previewTitle'), t('contractTemplate.previewBody'), [
      { text: t('contractTemplate.previewBlank'), onPress: () => runPreview('blank') },
      { text: t('contractTemplate.previewExample'), onPress: () => runPreview('example') },
      { text: t('common.cancel'), style: 'cancel' },
    ]);
  }

  /** Remet seulement les conditions générales par défaut (les mentions légales et réglages restent). */
  function handleResetConditions() {
    Alert.alert(t('contractTemplate.simple.resetConditionsTitle'), t('contractTemplate.simple.resetConditionsBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('contractTemplate.simple.resetConditions'),
        style: 'destructive',
        onPress: () => {
          change((o) => ({ ...o, conditions: defaultOptions().conditions }));
          setOpenCondition(null);
        },
      },
    ]);
  }

  function handleReset() {
    Alert.alert(t('contractTemplate.simple.resetTitle'), t('contractTemplate.simple.resetBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('contractTemplate.simple.reset'),
        style: 'destructive',
        onPress: async () => {
          try {
            await remove.mutateAsync();
            setOptions(defaultOptions());
            setDirty(false);
            setOpenCondition(null);
          } catch {
            setError(t('contractTemplate.saveError'));
          }
        },
      },
    ]);
  }

  async function persist(): Promise<boolean> {
    setError(null);
    try {
      await save.mutateAsync(options);
      setDirty(false);
      return true;
    } catch {
      setError(t('contractTemplate.saveError'));
      return false;
    }
  }

  useUnsavedChangesGuard(dirty, persist);

  async function handleSave() {
    setError(null);
    try {
      await save.mutateAsync(options);
      setDirty(false);
      Alert.alert(t('common.appName'), t('contractTemplate.saved'), [{ text: t('profil.signature.ok'), onPress: () => safeBack() }]);
    } catch {
      setError(t('contractTemplate.saveError'));
    }
  }

  return (
    <SettingsPage title={t('contractTemplate.simple.title')}>
        <ScrollView contentContainerStyle={{ gap: 22, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
          <TitledSection title={t('contractTemplate.simple.agencyTitle')}>
          <Card gap={8}>
            {(
              [
                ['name', detailsQuery.data?.nom],
                ['address', [detailsQuery.data?.adresse, detailsQuery.data?.ville].filter(Boolean).join(', ')],
                ['phone', detailsQuery.data?.telephone],
              ] as const
            ).map(([key, value]) => (
              <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name={value ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={value ? '#212528' : '#A8431A'} />
                <HText size={14} color={Brand.graphite} style={{ flex: 1 }}>
                  {t(`contractTemplate.simple.agencyFields.${key}`)} : {value ? value : t('contractTemplate.simple.agencyMissing')}
                </HText>
              </View>
            ))}
            <Btn label={t('contractTemplate.simple.agencyEdit')} onPress={() => router.push('/entreprise')} />
          </Card>
          </TitledSection>

          <Section number={1} title={t('contractTemplate.simple.legalTitle')}>
            <Field label={t('contractTemplate.simple.patente')} value={options.legal.patente} onChangeText={(patente) => change((o) => ({ ...o, legal: { ...o.legal, patente } }))} />
            <Field label={t('contractTemplate.simple.rc')} value={options.legal.rc} onChangeText={(rc) => change((o) => ({ ...o, legal: { ...o.legal, rc } }))} />
            <Field label={t('contractTemplate.simple.if')} value={options.legal.if} onChangeText={(value) => change((o) => ({ ...o, legal: { ...o.legal, if: value } }))} />
            <Field label={t('contractTemplate.simple.cnss')} value={options.legal.cnss} onChangeText={(cnss) => change((o) => ({ ...o, legal: { ...o.legal, cnss } }))} />
            {options.legal.extra.map((item, index) => (
              <ItemRow key={`${item.label}-${index}`} text={`${item.label} : ${item.value}`} label={t('contractTemplate.simple.remove')} onRemove={() => change((o) => ({ ...o, legal: { ...o.legal, extra: o.legal.extra.filter((_, i) => i !== index) } }))} />
            ))}
            <HText weight="bold" size={12} color={Brand.graphite}>{t('contractTemplate.simple.numberTitle')}</HText>
            <Field label={t('contractTemplate.simple.numberName')} placeholder={t('contractTemplate.simple.numberNamePlaceholder')} value={newNumber.label} onChangeText={(label) => setNewNumber((current) => ({ ...current, label }))} />
            <Field label={t('contractTemplate.simple.numberValue')} value={newNumber.value} onChangeText={(value) => setNewNumber((current) => ({ ...current, value }))} />
            <Btn label={t('contractTemplate.simple.numberAdd')} icon="add" onPress={addLegalNumber} disabled={!newNumber.label.trim() || !newNumber.value.trim()} />
          </Section>

          <Section number={2} title={t('contractTemplate.simple.clientTitle')}>
            {CLIENT_FIELD_KEYS.map((key) => (
              <SwitchRow key={key} label={t(`contractTemplate.simple.clientFields.${key}`)} value={options.clientFields[key]} onChange={(value) => setClientField(key, value)} />
            ))}
          </Section>

          <Section number={3} title={t('contractTemplate.simple.sectionsTitle')}>
            {SECTION_KEYS.map((key) => (
              <View key={key}>
                <SwitchRow label={t(`contractTemplate.simple.sections.${key}`)} value={options.sections[key]} onChange={(value) => setSection(key, value)} />
                {key === 'franchise' && options.sections.franchise ? (
                  <View className="gap-2 pb-2">
                    <Pressable onPress={() => setShowFranchise((open) => !open)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36 }}>
                      <Ionicons name="create-outline" size={16} color="#A8431A" />
                      <HText weight="bold" size={13} color="#A8431A">{showFranchise ? t('contractTemplate.simple.hideText') : t('contractTemplate.simple.editText')}</HText>
                    </Pressable>
                    {showFranchise ? <Field label={t('contractTemplate.simple.editText')} value={options.franchiseText} onChangeText={(franchiseText) => change((o) => ({ ...o, franchiseText }))} multiline /> : null}
                  </View>
                ) : null}
              </View>
            ))}
            <SwitchRow label={t('contractTemplate.simple.attachTariff')} value={options.attachTariff} onChange={(attachTariff) => change((o) => ({ ...o, attachTariff }))} />
          </Section>

          <Section number={4} title={t('contractTemplate.simple.extraTitle')}>
            {options.extraFields.map((name, index) => (
              <ItemRow key={`${name}-${index}`} text={name} label={t('contractTemplate.simple.remove')} onRemove={() => change((o) => ({ ...o, extraFields: o.extraFields.filter((_, i) => i !== index) }))} />
            ))}
            <Field label={t('contractTemplate.simple.extraName')} placeholder={t('contractTemplate.simple.extraPlaceholder')} value={newField} onChangeText={setNewField} />
            <Btn label={t('contractTemplate.simple.extraAdd')} icon="add" onPress={addExtraField} disabled={!newField.trim()} />
          </Section>

          {options.sections.conditions ? (
            <Section number={5} title={t('contractTemplate.simple.conditionsTitle')}>
              {options.conditions.map((condition, index) => {
                const open = openCondition === index;
                return (
                  <View key={index} style={{ borderRadius: 16, backgroundColor: '#F4F4F2', overflow: 'hidden' }}>
                    <Pressable onPress={() => setOpenCondition(open ? null : index)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, minHeight: 52 }}>
                      <HText weight="bold" size={14} color={Brand.graphite} style={{ flex: 1 }} numberOfLines={1}>
                        {`${index + 1}. ${condition.titleFr || condition.titleAr || t('contractTemplate.simple.newCondition')}`}
                      </HText>
                      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={Palette.textSecondary} />
                    </Pressable>
                    {open ? (
                      <View style={{ gap: 12, padding: 14, backgroundColor: Brand.white }}>
                        <Field label={t('contractTemplate.simple.conditionTitleFr')} value={condition.titleFr} onChangeText={(titleFr) => updateCondition(index, { titleFr })} />
                        <Field label={t('contractTemplate.simple.conditionTextFr')} value={condition.textFr} onChangeText={(textFr) => updateCondition(index, { textFr })} multiline />
                        <Field label={t('contractTemplate.simple.conditionTitleAr')} value={condition.titleAr} onChangeText={(titleAr) => updateCondition(index, { titleAr })} />
                        <Field label={t('contractTemplate.simple.conditionTextAr')} value={condition.textAr} onChangeText={(textAr) => updateCondition(index, { textAr })} multiline />
                        <Btn label={t('contractTemplate.simple.removeCondition')} icon="trash-outline" onPress={() => removeCondition(index)} />
                      </View>
                    ) : null}
                  </View>
                );
              })}
              <Btn label={t('contractTemplate.simple.addCondition')} icon="add" onPress={addCondition} />
              <Btn label={t('contractTemplate.simple.resetConditions')} onPress={handleResetConditions} />
            </Section>
          ) : null}

          <View style={{ paddingHorizontal: 20 }}><Btn label={t('contractTemplate.simple.reset')} onPress={handleReset} disabled={remove.isPending} /></View>
        </ScrollView>

        <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: Palette.border, backgroundColor: Brand.white, paddingHorizontal: 20, paddingTop: 12, paddingBottom: Math.max(insets.bottom, 12) }}>
          {error ? (
            <HText size={13} color="#A8431A">{error}</HText>
          ) : dirty ? (
            <HText size={13} color="#A8431A">{t('contractTemplate.simple.unsaved')}</HText>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Btn label={t('contractTemplate.preview')} icon="eye-outline" onPress={handlePreview} loading={previewing} disabled={previewing} />
            </View>
            <View style={{ flex: 1 }}>
              <BlackButton label={t('contractTemplate.save')} onPress={handleSave} disabled={save.isPending || !dirty} loading={save.isPending} />
            </View>
          </View>
        </View>
    </SettingsPage>
  );
}
