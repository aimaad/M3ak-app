import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { NextChevron } from '@/components/next-chevron';
import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { useLanguage } from '@/i18n/use-language';

import type { PendingEntry } from '../creation';
import { isLicenceDocument, type DocumentFormErrors, type DocumentFormValues } from '../documents';
import { DOCUMENT_TYPES, type DocumentType } from '../types';
import { CategoryToggles, DateField, Field, PhotoCard } from './form-ui';

type Uncertain = ('reference' | 'dateDelivrance' | 'expiresAt' | 'categories' | 'issuingAuthority')[];
const TWO_FACES: DocumentType[] = ['permis', 'cin', 'passeport'];

/** Carte d'un document à joindre : type (liste déroulante), photos recto/verso, dates, catégories (permis), détails repliés. */
export function PendingDocCard({ entry, errors, uncertain = [], required, onValues, onRecto, onVerso, onRemove }: {
  entry: PendingEntry; errors: DocumentFormErrors; uncertain?: Uncertain; required: boolean;
  onValues: (v: DocumentFormValues) => void; onRecto: (uri: string) => void; onVerso: (uri: string) => void; onRemove: () => void;
}) {
  const { t } = useLanguage();
  const v = entry.values;
  const [pickType, setPickType] = useState(false);
  const [more, setMore] = useState(false);
  const set = <K extends keyof DocumentFormValues>(key: K, value: DocumentFormValues[K]) => onValues({ ...v, [key]: value });
  const verify = (f: Uncertain[number]) => (uncertain.includes(f) ? t('customer.ocr.verifyField') : undefined);
  const err = (code: DocumentFormErrors[keyof DocumentFormErrors]) => (code ? t(`customer.documentForm.errors.${code}`) : undefined);
  const licence = isLicenceDocument(v.type);
  const twoFaces = TWO_FACES.includes(v.type);
  const typeLabel = t(`customer.documentTypes.${v.type}`);

  return (
    <View style={{ borderRadius: 22, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, padding: 14, gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <Pressable onPress={() => setPickType((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: pickType }} style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <HText weight="bold" size={10} color={Palette.textSecondary} style={{ letterSpacing: 1 }}>{t('customer.formUi.docType')}</HText>
            {required ? <View style={{ borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: '#FFF3EB' }}><HText weight="bold" size={10} color="#A8431A">{t('customer.formUi.required')}</HText></View> : null}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <HText font="display" weight="bold" size={18} color={Brand.graphite} style={{ flexShrink: 1 }}>{typeLabel}</HText>
            <Ionicons name={pickType ? 'chevron-up' : 'chevron-down'} size={16} color={Brand.graphite} />
          </View>
        </Pressable>
        <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={t('customer.documentsManager.removePending')} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#F0F0EE', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="trash-outline" size={17} color={Palette.textSecondary} />
        </Pressable>
      </View>

      {pickType ? (
        <View style={{ borderRadius: 16, backgroundColor: '#F4F4F2', overflow: 'hidden' }}>
          {DOCUMENT_TYPES.map((type) => (
            <Pressable key={type} onPress={() => { set('type', type); setPickType(false); }} accessibilityRole="radio" accessibilityState={{ selected: v.type === type }} style={{ minHeight: 48, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <HText weight={v.type === type ? 'bold' : 'regular'} size={14} color={Brand.graphite}>{t(`customer.documentTypes.${type}`)}</HText>
              {v.type === type ? <Ionicons name="checkmark" size={18} color="#CA531D" /> : null}
            </Pressable>
          ))}
        </View>
      ) : null}

      {v.type === 'autre' ? <Field label={t('customer.documentForm.customLabel')} value={v.customLabel} onChangeText={(x) => set('customLabel', x)} placeholder={t('customer.documentForm.customLabelPlaceholder')} error={err(errors.customLabel)} /> : null}

      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <PhotoCard label={t('vehicle.quickCreate.face.recto')} uri={entry.localUri} onPick={onRecto} />
          {twoFaces ? <PhotoCard label={t('vehicle.quickCreate.face.verso')} uri={entry.localUriVerso ?? null} onPick={onVerso} /> : <View style={{ flex: 1 }} />}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <HText size={11} color={Palette.textSecondary} style={{ flexShrink: 1 }}>{twoFaces ? t('customer.formUi.bothFaces') : t('customer.formUi.oneFile')}</HText>
          <HText weight="bold" size={11} color={Brand.graphite}>{t('customer.formUi.cameraOrGallery')}</HText>
        </View>
      </View>

      {!licence ? <Field label={t(v.type === 'cin' || v.type === 'passeport' ? 'customer.formUi.number' : 'customer.documentForm.reference')} value={v.reference} onChangeText={(x) => set('reference', x)} autoCapitalize="characters" mono warning={verify('reference')} /> : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {licence ? <DateField flex label={t('customer.documentForm.dateDelivrance')} value={v.dateDelivrance} onChange={(x) => set('dateDelivrance', x)} placeholder={t('customer.formUi.datePlaceholder')} error={err(errors.dateDelivrance)} warning={verify('dateDelivrance')} /> : null}
        <DateField flex label={t('customer.documentForm.expiresAt')} required={licence || required} value={v.expiresAt} onChange={(x) => set('expiresAt', x)} placeholder={t('customer.formUi.datePlaceholder')} error={err(errors.expiresAt)} warning={verify('expiresAt')} />
      </View>
      {licence ? <CategoryToggles label={t('customer.documentForm.categories')} value={v.categories} onChange={(x) => set('categories', x)} /> : null}

      {licence ? (
        <View style={{ gap: 12 }}>
          <Pressable onPress={() => setMore((m) => !m)} accessibilityRole="button" accessibilityState={{ expanded: more }} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36 }}>
            <NextChevron state={more ? 'down' : 'forward'} size={14} color={Brand.graphite} />
            <HText weight="bold" size={13} color={Brand.graphite}>{t('customer.formUi.moreDetails')}</HText>
            <HText size={12} color={Palette.textSecondary} style={{ flexShrink: 1 }}>{` · ${t('customer.formUi.moreDetailsHint')}`}</HText>
          </Pressable>
          {more ? (
            <>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Field flex label={t('customer.documentForm.reference')} value={v.reference} onChangeText={(x) => set('reference', x)} autoCapitalize="characters" mono warning={verify('reference')} />
                <Field flex label={t('customer.documentForm.issuingAuthority')} value={v.issuingAuthority} onChangeText={(x) => set('issuingAuthority', x)} warning={verify('issuingAuthority')} />
              </View>
              <Field label={t('customer.documentForm.notes')} value={v.notes} onChangeText={(x) => set('notes', x)} multiline />
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
