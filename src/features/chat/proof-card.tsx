import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, View } from 'react-native';

import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { displayCase } from '@/features/vehicles/detail/names';
import { isolatePlate } from '@/features/vehicles/plate-bidi';
import { useLanguage } from '@/i18n/use-language';

import { loadProofUrls, sendProofs } from './proof-api';
import type { ProofItem, ProofPhoto, ProofSide } from './types';

const money = (n: number) => `${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} MAD`;

function Photos({ label, side, urls, locale }: { label: string; side: ProofSide | null; urls: Record<string, string>; locale: string }) {
  const { t } = useLanguage();
  const photo: ProofPhoto | undefined = side?.photos[0];
  const url = photo ? urls[photo.id] : undefined;
  const when = photo?.serverTime ?? side?.at ?? null;
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <View style={{ height: 110, borderRadius: 10, backgroundColor: Palette.surfaceAlt, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
        {url ? <Image source={{ uri: url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityLabel={label} /> : <HText size={11} color={Palette.textSecondary}>{t('chatProof.noPhoto')}</HText>}
      </View>
      <HText weight="semibold" size={12}>
        {when ? t('chatProof.photoAt', { label, date: new Date(when).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }) : label}
      </HText>
    </View>
  );
}

function ProofCard({ item }: { item: ProofItem }) {
  const { t, language } = useLanguage();
  const locale = language === 'ar' ? 'ar-MA' : 'fr-FR';
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const ids = [...(item.before?.photos ?? []), ...(item.after?.photos ?? [])].map((p) => p.id).join(',');
  useEffect(() => {
    let active = true;
    if (ids) void loadProofUrls(ids.split(',')).then((next) => { if (active) setUrls(next); }).catch(() => undefined);
    return () => { active = false; };
  }, [ids]);

  const zone = t(`inspection.analysis.zonesLabel.${item.zone}`);
  const kind = t(`inspection.analysis.types.${item.damageType}`);
  const responsible =
    item.attribution === 'location' ? t('chatProof.responsibleCustomer', { customer: item.customer ?? '—', rental: item.rentalNumber ?? '' })
    : item.attribution === 'agence' ? t('chatProof.responsibleAgency')
    : t('chatProof.responsibleUnknown');
  const tone = item.attribution === 'location' ? Palette.error : item.attribution === 'agence' ? Brand.graphite : Brand.parcInspect;

  async function openFile() {
    if (item.rentalId) router.push({ pathname: '/locations/[id]', params: { id: item.rentalId } });
    else router.push({ pathname: '/flotte/[id]', params: { id: item.vehicleId } });
  }
  async function send() {
    if (!item.rentalId) return;
    setSending(true);
    try {
      const result = await sendProofs(item, (customer, link) => t('chatProof.whatsapp', { customer, link }));
      // Le rapport n'existe pas encore : l'écran de la retenue le prépare (photos avant/après, signatures) puis l'envoie.
      if (result === 'needs_report') router.push({ pathname: '/retour/[id]/retenue', params: { id: item.rentalId } });
    } catch {
      Alert.alert(t('common.appName'), t('chatProof.sendError'));
    } finally {
      setSending(false);
    }
  }

  return (
    <View style={{ backgroundColor: Palette.card, borderWidth: 1, borderColor: Palette.border, borderRadius: 14, padding: 12, gap: 10 }}>
      <View style={{ gap: 2 }}>
        <HText weight="semibold" size={14}>{`${displayCase(item.vehicle)}${item.plate ? ` · ${isolatePlate(item.plate)}` : ''}`}</HText>
        <HText size={13} color={Palette.textSecondary}>{[zone, kind, item.severity ? t(`retour.etat.severities.${item.severity}`) : null].filter(Boolean).join(' · ')}</HText>
        <HText weight="medium" size={13} color={tone}>{responsible}</HText>
        <StatusPills item={item} />
      </View>

      {item.before ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Photos label={t('chatProof.before')} side={item.before} urls={urls} locale={locale} />
          <Photos label={t('chatProof.after')} side={item.after} urls={urls} locale={locale} />
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <HText size={13} color={Brand.parcInspect}>{t('chatProof.noBefore')}</HText>
          {item.after ? <View style={{ flexDirection: 'row' }}><Photos label={t('chatProof.after')} side={item.after} urls={urls} locale={locale} /><View style={{ flex: 1 }} /></View> : null}
        </View>
      )}

      <View style={{ gap: 4 }}>
        {item.facts.map((fact) => {
          const label = t(`chatProof.facts.${fact.key}`, { name: fact.value ?? '' });
          return (
            <View key={fact.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} accessible accessibilityLabel={fact.ok ? label : t('chatProof.factsNo', { label })}>
              <Ionicons name={fact.ok ? 'checkmark-circle' : 'close-circle'} size={16} color={fact.ok ? Palette.success : Palette.textMuted} />
              <HText size={12} color={fact.ok ? Palette.textPrimary : Palette.textSecondary} style={{ flex: 1 }}>{label}</HText>
            </View>
          );
        })}
      </View>

      {item.attribution === 'location' ? (
        <View style={{ gap: 4, borderTopWidth: 1, borderTopColor: Palette.surfaceAlt, paddingTop: 8 }}>
          <HText weight="semibold" size={12}>{t('chatProof.retenueTitle')}</HText>
          {item.retenue === null ? (
            <HText size={12} color={Palette.textSecondary}>{t('chatProof.retenueHidden')}</HText>
          ) : item.retenue.length === 0 ? (
            <HText size={12} color={Palette.textSecondary}>{t('chatProof.retenueNone')}</HText>
          ) : (
            item.retenue.map((line, index) => (
              <View key={index} style={{ gap: 1 }}>
                <HText size={12}>{`${line.label} : ${line.removed ? t('chatProof.retenueRemoved') : money(line.amount)}${line.adjustedFrom !== null && line.adjustedFrom !== line.amount ? ` (${t('chatProof.retenueFrom', { amount: money(line.adjustedFrom) })})` : ''}`}</HText>
                {line.reason ? <HText size={11} color={Palette.textSecondary}>{t('chatProof.retenueReason', { reason: line.reason })}</HText> : null}
              </View>
            ))
          )}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Ionicons name="shield-checkmark" size={15} color={Palette.success} />
        <HText size={11} color={Palette.textSecondary} style={{ flex: 1 }}>{t('chatProof.secure')}</HText>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Pressable onPress={() => void openFile()} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: Palette.border, backgroundColor: Palette.card }}>
          <HText weight="semibold" size={13}>{t('chatProof.openFile')}</HText>
        </Pressable>
        {item.attribution === 'location' && item.rentalId ? (
          <Pressable onPress={() => void send()} disabled={sending} accessibilityRole="button" accessibilityState={{ busy: sending }} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 22, backgroundColor: Brand.graphite, opacity: sending ? 0.7 : 1, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {sending ? <ActivityIndicator size="small" color={Brand.white} /> : <Ionicons name="logo-whatsapp" size={15} color={Brand.white} />}
            <HText weight="semibold" size={13} color={Brand.white}>{sending ? t('chatProof.sending') : t('chatProof.sendProofs')}</HText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** « Payé par le locataire / non payé » et « réparé / non réparé » : jamais « non payé » quand il n'y a pas de locataire à facturer. */
function StatusPills({ item }: { item: ProofItem }) {
  const { t } = useLanguage();
  const pill = (label: string, ok: boolean) => (
    <View style={{ borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: ok ? '#E8F3EC' : '#FFF3EB' }}>
      <HText weight="semibold" size={11} color={ok ? Palette.success : '#A8431A'}>{label}</HText>
    </View>
  );
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingTop: 4 }}>
      {item.attribution === 'location' ? pill(t(item.paidByRenter ? 'chatProof.paid' : 'chatProof.unpaid'), item.paidByRenter) : null}
      {pill(t(item.repaired ? 'chatProof.repaired' : 'chatProof.notRepaired'), item.repaired)}
    </View>
  );
}

/**
 * « C'est ce dommage ? » : un seul dommage (photo, voiture, zone, date) avec « Oui » et « Non, un autre ». Les boutons ne sont actifs que
 * sur la dernière réponse ; après, la carte reste affichée sans boutons.
 */
function ConfirmCard({ item, active, onChoose }: { item: ProofItem; active: boolean; onChoose?: (item: ProofItem, yes: boolean) => void }) {
  const { t, language } = useLanguage();
  const locale = language === 'ar' ? 'ar-MA' : 'fr-FR';
  const [urls, setUrls] = useState<Record<string, string>>({});
  const photo = item.after?.photos[0] ?? item.before?.photos[0];
  const photoId = photo?.id;
  useEffect(() => {
    let live = true;
    if (photoId) void loadProofUrls([photoId]).then((next) => live && setUrls(next)).catch(() => undefined);
    return () => { live = false; };
  }, [photoId]);
  const when = item.after?.at ?? null;
  const url = photoId ? urls[photoId] : undefined;
  return (
    <View style={{ backgroundColor: Palette.card, borderWidth: 1, borderColor: Palette.border, borderRadius: 14, padding: 12, gap: 10 }}>
      <View style={{ height: 150, borderRadius: 10, backgroundColor: Palette.surfaceAlt, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
        {url ? <Image source={{ uri: url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityLabel={t('chatProof.confirmPhoto')} /> : <HText size={12} color={Palette.textSecondary}>{t('chatProof.noPhoto')}</HText>}
      </View>
      <View style={{ gap: 2 }}>
        <HText weight="semibold" size={14}>{`${displayCase(item.vehicle)}${item.plate ? ` · ${isolatePlate(item.plate)}` : ''}`}</HText>
        <HText size={13} color={Palette.textSecondary}>{[t(`inspection.analysis.zonesLabel.${item.zone}`), t(`inspection.analysis.types.${item.damageType}`), item.severity ? t(`retour.etat.severities.${item.severity}`) : null].filter(Boolean).join(' · ')}</HText>
        {when ? <HText size={12} color={Palette.textSecondary}>{t('chatProof.confirmSeenOn', { date: new Date(when).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }) })}</HText> : null}
      </View>
      {active && onChoose ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable onPress={() => onChoose(item, true)} accessibilityRole="button" style={{ flex: 1 }}>
            <View style={{ minHeight: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.orangeLight }}>
              <HText weight="bold" size={14} color={Brand.white}>{t('chatProof.confirmYes')}</HText>
            </View>
          </Pressable>
          <Pressable onPress={() => onChoose(item, false)} accessibilityRole="button" style={{ flex: 1 }}>
            <View style={{ minHeight: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F0F0EE' }}>
              <HText weight="bold" size={14} color={Brand.graphite}>{t('chatProof.confirmNo')}</HText>
            </View>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

/** Cartes « preuve » (un dommage chacune) sous la réponse du chat. */
export function ProofCardView({ items, confirm = false, active = false, onChoose }: { items: ProofItem[]; confirm?: boolean; active?: boolean; onChoose?: (item: ProofItem, yes: boolean) => void }) {
  if (confirm && items[0]) return <ConfirmCard item={items[0]} active={active} onChoose={onChoose} />;
  return (
    <View style={{ gap: 10 }}>
      {items.map((item) => (
        <ProofCard key={item.damageId} item={item} />
      ))}
    </View>
  );
}
