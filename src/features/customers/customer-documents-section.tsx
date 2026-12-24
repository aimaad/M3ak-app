import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';

import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ZoomableImage } from '@/components/zoomable-image';
import { ThemedText } from '@/components/themed-text';
import { Ionicons } from '@expo/vector-icons';
import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { IconBadge, Pill, SectionTitle } from './detail/detail-ui';
import { TypeSheet } from './form/form-ui';
import { MONO } from './list/list-ui';
import { useSignedUrl } from '@/features/storage/hooks';
import { useLanguage } from '@/i18n/use-language';

import { DocumentForm } from './document-form';
import {
  documentExpiryStatus,
  documentLabel,
  documentToFormValues,
  EMPTY_DOCUMENT_FORM,
  isDocumentFormValid,
  toDocumentInput,
  validateDocumentForm,
  type DocumentFormValues,
} from './documents';
import { CUSTOMER_DOCUMENTS_BUCKET, type DocumentOwner } from './documents-api';
import {
  useAddDocument,
  useDeleteDocument,
  useOwnerDocuments,
  useReplaceDocumentFile,
  useUpdateDocument,
} from './hooks';
import { DOCUMENT_TYPES, type CustomerDocument, type DocumentType } from './types';

type Props = {
  agencyId: string;
  owner: DocumentOwner;
  /** Suppression réservée aux responsables (vérifiée aussi côté serveur). */
  canDelete: boolean;
  /** Pour un conducteur qui est une fiche client, ses documents sont ceux du client : lecture depuis la fiche client. */
  title?: string;
};

const TYPE_ICON: Record<DocumentType, keyof typeof Ionicons.glyphMap> = {
  permis: 'car-outline', cin: 'id-card-outline', passeport: 'airplane-outline', justificatif_domicile: 'home-outline', autre_justificatif: 'document-attach-outline', autre: 'document-outline',
};

function daysUntil(iso: string): number {
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000);
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

async function pickReplacementPhoto(source: 'camera' | 'library'): Promise<string | null> {
  const permission =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) return null;
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync({ quality: 0.7 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
  return result.canceled ? null : (result.assets[0]?.uri ?? null);
}

function DocumentThumbnail({ path, label }: { path: string; label: string }) {
  const { data: url, isLoading } = useSignedUrl(CUSTOMER_DOCUMENTS_BUCKET, path);
  if (isLoading || !url) {
    return (
      <View className="h-28 flex-1 items-center justify-center rounded-2xl bg-background">
        <ActivityIndicator color={Palette.primary} />
      </View>
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <ZoomableImage uri={url} label={label} style={{ borderRadius: 16 }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: 8, bottom: 8, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: 'rgba(33,37,40,0.85)' }}>
        <HText weight="bold" size={10} color={Brand.white}>{label}</HText>
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', right: 8, bottom: 8, width: 26, height: 26, borderRadius: 13, backgroundColor: 'rgba(33,37,40,0.85)', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="search" size={13} color={Brand.white} />
      </View>
    </View>
  );
}

function RoundIcon({ icon, label, onPress, disabled }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#F0F0EE', alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}>
      <Ionicons name={icon} size={17} color={Brand.graphite} />
    </Pressable>
  );
}

function DocumentCard({
  doc,
  agencyId,
  owner,
  canDelete,
}: {
  doc: CustomerDocument;
  agencyId: string;
  owner: DocumentOwner;
  canDelete: boolean;
}) {
  const { t } = useLanguage();
  const updateDocument = useUpdateDocument(owner);
  const replaceFile = useReplaceDocumentFile(owner);
  const deleteDocument = useDeleteDocument(owner);

  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState<DocumentFormValues>(() => documentToFormValues(doc));
  const [touched, setTouched] = useState(false);

  const status = documentExpiryStatus(doc);
  const errors = validateDocumentForm(values);

  async function handleSave() {
    setTouched(true);
    if (!isDocumentFormValid(errors)) return;
    try {
      await updateDocument.mutateAsync({ id: doc.id, input: toDocumentInput(values) });
      setEditing(false);
    } catch {
      Alert.alert(t('common.appName'), t('customer.documentsManager.saveError'));
    }
  }

  function handleReplace() {
    Alert.alert(t('customer.documentsManager.replaceFile'), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      ...(['camera', 'library'] as const).map((source) => ({
        text: t(source === 'camera' ? 'common.camera' : 'common.gallery'),
        onPress: async () => {
          const uri = await pickReplacementPhoto(source);
          if (!uri) return;
          try {
            await replaceFile.mutateAsync({ agencyId, doc, localUri: uri });
          } catch {
            Alert.alert(t('common.appName'), t('customer.documentsManager.uploadError'));
          }
        },
      })),
    ]);
  }

  function handleDelete() {
    Alert.alert(t('customer.documentsManager.deleteConfirmTitle'), t('customer.documentsManager.deleteConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('customer.documentsManager.delete'),
        style: 'destructive',
        onPress: () =>
          deleteDocument.mutate(doc, {
            onError: () => Alert.alert(t('common.appName'), t('customer.documentsManager.deleteError')),
          }),
      },
    ]);
  }

  const soon = status === 'expiring_soon' || status === 'expired';
  const left = doc.expiresAt ? daysUntil(doc.expiresAt) : null;
  const licence = doc.type === 'permis';

  return (
    <View style={{ borderRadius: 24, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, padding: 14, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <IconBadge icon={TYPE_ICON[doc.type]} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <HText weight="bold" size={15} color={Brand.graphite}>{documentLabel(doc, t)}</HText>
          {doc.reference ? <HText size={12} color={Palette.textSecondary} style={{ fontFamily: MONO }}>{doc.reference}</HText> : null}
        </View>
        {status === 'no_date' ? null : (
          <View style={{ alignItems: 'flex-end', gap: 3 }}>
            {soon ? (
              <Pill tone="orange" label={status === 'expired' ? t('customer.documentsManager.expiredShort') : t('customer.documentsManager.expiresIn', { count: Math.max(0, left ?? 0) })} />
            ) : (
              <Pill tone="grey" icon="checkmark" label={t('customer.documentsManager.validShort')} />
            )}
            <HText size={11} color={Palette.textSecondary}>{soon ? formatDate(doc.expiresAt as string) : t('customer.documentsManager.validUntil', { date: formatDate(doc.expiresAt as string) })}</HText>
          </View>
        )}
      </View>

      {doc.path ? (
        <View className="flex-row gap-2" style={{ height: 112 }}>
          <DocumentThumbnail path={doc.path} label={t('vehicle.quickCreate.face.recto')} />
          {doc.pathVerso ? <DocumentThumbnail path={doc.pathVerso} label={t('vehicle.quickCreate.face.verso')} /> : null}
        </View>
      ) : (
        <View style={{ minHeight: 52, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#C9C9C6', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12 }}>
          <Ionicons name="document-outline" size={16} color={Palette.textSecondary} />
          <HText size={12} color={Palette.textSecondary} style={{ flexShrink: 1 }}>{t('customer.documentsManager.noFile')}</HText>
        </View>
      )}

      {licence && (doc.issuingAuthority || doc.categories.length > 0) ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {doc.issuingAuthority ? (
            <View style={{ flex: 1, borderRadius: 12, backgroundColor: '#F4F4F2', padding: 10, gap: 2 }}>
              <HText size={10} color={Palette.textSecondary}>{t('customer.documentsManager.issuedAt')}</HText>
              <HText weight="bold" size={13} color={Brand.graphite} numberOfLines={1}>{doc.issuingAuthority}</HText>
            </View>
          ) : null}
          {doc.categories.length > 0 ? (
            <View style={{ flex: 1, borderRadius: 12, backgroundColor: '#F4F4F2', padding: 10, gap: 2 }}>
              <HText size={10} color={Palette.textSecondary}>{t('customer.documentsManager.categoriesShort')}</HText>
              <HText weight="bold" size={13} color={Brand.graphite} numberOfLines={1}>{doc.categories.join(', ')}</HText>
            </View>
          ) : null}
        </View>
      ) : !licence && doc.issuingAuthority ? <HText size={12} color={Palette.textSecondary}>{doc.issuingAuthority}</HText> : null}

      {doc.notes ? <HText size={13} color={Brand.graphite}>{doc.notes}</HText> : null}

      {editing ? (
        <View className="gap-3 border-t border-border pt-3">
          <DocumentForm
            values={values}
            onChange={setValues}
            errors={touched ? errors : {}}
            localUri={null}
            onPickFile={() => undefined}
            lockType
            hideFile
          />
          <View className="flex-row gap-2">
            <Button
              label={t('common.cancel')}
              variant="secondary"
              size="sm"
              style={{ flex: 1 }}
              onPress={() => {
                setValues(documentToFormValues(doc));
                setTouched(false);
                setEditing(false);
              }}
            />
            <Button
              label={updateDocument.isPending ? t('customer.form.saving') : t('customer.form.save')}
              size="sm"
              style={{ flex: 1 }}
              disabled={updateDocument.isPending}
              loading={updateDocument.isPending}
              onPress={handleSave}
            />
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <HText size={11} color={Palette.textSecondary} style={{ flex: 1 }}>
            {t('customer.documentsManager.addedBy', { name: doc.uploadedByName ?? t('customer.documentsManager.unknownMember'), date: formatDate(doc.uploadedAt) })}
          </HText>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <RoundIcon icon="pencil-outline" label={t('customer.documentsManager.edit')} onPress={() => setEditing(true)} />
            <RoundIcon icon="swap-horizontal-outline" label={t('customer.documentsManager.replaceFile')} onPress={handleReplace} disabled={replaceFile.isPending} />
            {canDelete ? <RoundIcon icon="trash-outline" label={t('customer.documentsManager.delete')} onPress={handleDelete} disabled={deleteDocument.isPending} /> : null}
          </View>
        </View>
      )}
    </View>
  );
}

/**
 * Section « Documents » d'une fiche (client ou conducteur) : plusieurs documents de types
 * différents, ajout, correction, remplacement du fichier et suppression selon les permissions.
 * Aucun document n'est obligatoire pour une fiche : les exigences avant départ sont définies à part.
 */
export function CustomerDocumentsSection({ agencyId, owner, canDelete, title }: Props) {
  const { t } = useLanguage();
  const documentsQuery = useOwnerDocuments(owner);
  const addDocument = useAddDocument(owner);

  const [adding, setAdding] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [values, setValues] = useState<DocumentFormValues>(EMPTY_DOCUMENT_FORM);
  const [localUri, setLocalUri] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const errors = validateDocumentForm(values);
  const documents = documentsQuery.data ?? [];
  // Même seuil (30 jours) que le compteur « Docs bientôt expirés » de la liste.
  const soonCount = documents.filter((d) => d.expiresAt && daysUntil(d.expiresAt) <= 30).length;

  function reset() {
    setValues(EMPTY_DOCUMENT_FORM);
    setLocalUri(null);
    setTouched(false);
    setError(null);
    setAdding(false);
  }

  async function handleAdd() {
    setTouched(true);
    setError(null);
    if (!isDocumentFormValid(errors)) return;
    try {
      await addDocument.mutateAsync({ agencyId, input: toDocumentInput(values), localUri });
      reset();
    } catch {
      setError(t('customer.documentsManager.saveError'));
    }
  }

  return (
    <View className="gap-3">
      <SectionTitle right={soonCount > 0 ? <Pill tone="orange" label={t('customer.documentsManager.soonCount', { count: soonCount })} /> : undefined}>{title ?? t('customer.documentsSection')}</SectionTitle>

      {documentsQuery.isLoading ? (
        <ActivityIndicator color={Palette.primary} />
      ) : documentsQuery.isError ? (
        <ThemedText type="small" style={{ color: '#A8431A' }}>
          {t('customer.documentsManager.loadError')}
        </ThemedText>
      ) : documents.length === 0 ? (
        <View className="items-center rounded-2xl border border-dashed border-border bg-card px-4 py-5">
          <ThemedText type="small" themeColor="textSecondary" className="text-center">
            {t('customer.documentsManager.empty')}
          </ThemedText>
        </View>
      ) : (
        documents.map((doc) => (
          <DocumentCard key={doc.id} doc={doc} agencyId={agencyId} owner={owner} canDelete={canDelete} />
        ))
      )}

      {adding ? (
        <Card className="gap-3">
          <ThemedText type="smallBold">{t('customer.documentsManager.addTitle')}</ThemedText>
          <DocumentForm
            values={values}
            onChange={setValues}
            errors={touched ? errors : {}}
            localUri={localUri}
            onPickFile={setLocalUri}
          />
          {error ? (
            <ThemedText type="small" style={{ color: Palette.error }}>
              {error}
            </ThemedText>
          ) : null}
          <View className="flex-row gap-2">
            <Button label={t('common.cancel')} variant="secondary" size="sm" style={{ flex: 1 }} onPress={reset} />
            <Button
              label={addDocument.isPending ? t('customer.form.saving') : t('customer.documentsManager.add')}
              size="sm"
              style={{ flex: 1 }}
              disabled={addDocument.isPending}
              loading={addDocument.isPending}
              onPress={handleAdd}
            />
          </View>
        </Card>
      ) : (
        <Pressable onPress={() => setSheetOpen(true)} accessibilityRole="button" style={{ minHeight: 54, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#B9B9B6', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <Ionicons name="add" size={20} color={Brand.graphite} />
          <HText weight="bold" size={14} color={Brand.graphite}>{t('customer.documentsManager.addButton')}</HText>
        </Pressable>
      )}
      <TypeSheet
        visible={sheetOpen} title={t('customer.formUi.addSheetTitle')} onClose={() => setSheetOpen(false)}
        options={DOCUMENT_TYPES.map((type) => ({ key: type, label: t(`customer.documentTypes.${type}`) }))}
        onPick={(key) => { setValues({ ...EMPTY_DOCUMENT_FORM, type: key as DocumentType }); setLocalUri(null); setTouched(false); setSheetOpen(false); setAdding(true); }}
      />
    </View>
  );
}
