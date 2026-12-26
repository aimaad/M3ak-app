import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { useSignedUrl } from '@/features/storage/hooks';
import { useLanguage } from '@/i18n/use-language';

import {
  documentLabel, documentToFormValues, isDocumentFormValid, isLicenceDocument, toDocumentInput, validateDocumentForm,
  type DocumentFormValues,
} from '../documents';
import { CUSTOMER_DOCUMENTS_BUCKET, type DocumentOwner } from '../documents-api';
import { CategoryToggles, DateField, Field, PhotoCard } from '../form/form-ui';
import { useReplaceDocumentFile, useUpdateDocument } from '../hooks';
import type { CustomerDocument } from '../types';
import { IconBadge } from './detail-ui';

const TWO_FACES = ['permis', 'cin', 'passeport'];

/** Photo déjà enregistrée (lien signé) ou nouvelle photo choisie : toucher = caméra ou galerie. */
function FaceCard({ label, path, local, onPick }: { label: string; path: string | null; local: string | null; onPick: (uri: string) => void }) {
  const { data: url, isLoading } = useSignedUrl(CUSTOMER_DOCUMENTS_BUCKET, local ? undefined : (path ?? undefined));
  if (!local && path && isLoading) {
    return <View style={{ flex: 1, aspectRatio: 1.58, borderRadius: 16, backgroundColor: '#F0F0EE', alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={Palette.primary} /></View>;
  }
  return <PhotoCard label={label} uri={local ?? url ?? null} onPick={onPick} />;
}

/**
 * Modification complète d'un document de la fiche : photos (recto/verso, remplaçables), numéro, dates,
 * catégories, autorité, notes. Rien n'est enregistré avant « Enregistrer les modifications ».
 */
export function DocumentEditPanel({ doc, agencyId, owner, onClose }: { doc: CustomerDocument; agencyId: string; owner: DocumentOwner; onClose: () => void }) {
  const { t } = useLanguage();
  const update = useUpdateDocument(owner);
  const replace = useReplaceDocumentFile(owner);
  const [values, setValues] = useState<DocumentFormValues>(() => documentToFormValues(doc));
  const [localRecto, setLocalRecto] = useState<string | null>(null);
  const [localVerso, setLocalVerso] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const errors = validateDocumentForm(values);
  const shownErrors = touched ? errors : {};
  const licence = isLicenceDocument(values.type);
  const twoFaces = TWO_FACES.includes(values.type);
  const set = <K extends keyof DocumentFormValues>(key: K, value: DocumentFormValues[K]) => setValues((v) => ({ ...v, [key]: value }));
  const err = (code: string | undefined) => (code ? t(`customer.documentForm.errors.${code}`) : undefined);
  const changed = localRecto !== null || localVerso !== null || JSON.stringify(values) !== JSON.stringify(documentToFormValues(doc));

  async function save() {
    setTouched(true);
    setError(null);
    if (!isDocumentFormValid(errors)) return;
    setSaving(true);
    try {
      await update.mutateAsync({ id: doc.id, input: toDocumentInput(values) });
      if (localRecto) await replace.mutateAsync({ agencyId, doc, localUri: localRecto, face: 'recto' });
      if (localVerso) await replace.mutateAsync({ agencyId, doc, localUri: localVerso, face: 'verso' });
      onClose();
    } catch {
      setError(t('customer.documentsManager.saveError'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={{ gap: 14, borderTopWidth: 1, borderTopColor: '#EEEEEC', paddingTop: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconBadge icon="create-outline" tone="orange" />
        <View style={{ flex: 1, gap: 2 }}>
          <HText font="display" weight="bold" size={16} color={Brand.graphite}>{t('customer.documentsManager.editTitle')}</HText>
          <HText size={12} color={Palette.textSecondary}>{documentLabel(doc, t)}</HText>
        </View>
      </View>
      <HText size={12} color={Palette.textSecondary}>{t('customer.documentsManager.editIntro')}</HText>

      {values.type === 'autre' ? (
        <Field label={t('customer.documentForm.customLabel')} required value={values.customLabel} onChangeText={(x) => set('customLabel', x)} placeholder={t('customer.documentForm.customLabelPlaceholder')} error={err(shownErrors.customLabel)} />
      ) : null}

      <View style={{ gap: 8 }}>
        <HText weight="bold" size={12} color={Brand.graphite}>{t('customer.documentsManager.editPhotos')}</HText>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <FaceCard label={t('vehicle.quickCreate.face.recto')} path={doc.path} local={localRecto} onPick={setLocalRecto} />
          {twoFaces ? <FaceCard label={t('vehicle.quickCreate.face.verso')} path={doc.pathVerso ?? null} local={localVerso} onPick={setLocalVerso} /> : <View style={{ flex: 1 }} />}
        </View>
        <HText size={11} color={Palette.textSecondary}>
          {localRecto || localVerso ? t('customer.documentsManager.editPhotoNew') : t('customer.documentsManager.editPhotoHint')}
        </HText>
      </View>

      <Field label={t(values.type === 'cin' || values.type === 'passeport' ? 'customer.formUi.number' : 'customer.documentForm.reference')} value={values.reference} onChangeText={(x) => set('reference', x)} autoCapitalize="characters" mono />

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <DateField flex label={t('customer.documentForm.dateDelivrance')} value={values.dateDelivrance} onChange={(x) => set('dateDelivrance', x)} placeholder={t('customer.formUi.datePlaceholder')} error={err(shownErrors.dateDelivrance)} />
        <DateField flex label={t('customer.documentForm.expiresAt')} value={values.expiresAt} onChange={(x) => set('expiresAt', x)} placeholder={t('customer.formUi.datePlaceholder')} error={err(shownErrors.expiresAt)} />
      </View>
      {licence ? <CategoryToggles label={t('customer.documentForm.categories')} value={values.categories} onChange={(x) => set('categories', x)} /> : null}
      <Field label={t('customer.documentForm.issuingAuthority')} value={values.issuingAuthority} onChangeText={(x) => set('issuingAuthority', x)} />
      <Field label={t('customer.documentForm.notes')} value={values.notes} onChangeText={(x) => set('notes', x)} multiline />

      {error ? <HText size={12} color="#A8431A">{error}</HText> : null}

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Pressable onPress={onClose} disabled={saving} accessibilityRole="button" style={{ flex: 1, minHeight: 52, borderRadius: 26, backgroundColor: '#F0F0EE', alignItems: 'center', justifyContent: 'center' }}>
          <HText weight="bold" size={14} color={Brand.graphite}>{t('common.cancel')}</HText>
        </Pressable>
        <Pressable onPress={save} disabled={saving || !changed} accessibilityRole="button" style={{ flex: 2, minHeight: 52, borderRadius: 26, backgroundColor: '#212528', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: saving || !changed ? 0.5 : 1 }}>
          {saving ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="checkmark-circle" size={18} color="#EC7A45" />}
          <HText weight="bold" size={14} color={Brand.white}>{saving ? t('customer.form.saving') : t('customer.documentsManager.editSave')}</HText>
        </Pressable>
      </View>
    </View>
  );
}
