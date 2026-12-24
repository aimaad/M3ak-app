import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Animated, Easing, Image, Pressable, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Brand, Palette } from '@/constants/theme';
import { HText, MicroLabel } from '@/features/dashboard/home-ui';
import { CompactPlate } from '@/features/rentals/booking/ui';
import { useSignedUrl } from '@/features/storage/hooks';
import { VEHICLE_PHOTOS_BUCKET } from '@/features/vehicles/api';
import { DEFAULT_VEHICLE_IMAGE } from '@/features/vehicles/vehicle-image';
import { useLanguage } from '@/i18n/use-language';

import type { ContractStatus } from '../types';

const INK = '#212528';
export const PAGE_BG = '#F2F2F0';
const money = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('fr-FR'));

const dayMonth = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const yearTime = (iso: string) => `${new Date(iso).getFullYear()} · ${new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;

const STATUS_ICON: Record<ContractStatus, keyof typeof Ionicons.glyphMap> = {
  preparation: 'create-outline', pret_a_signer: 'create-outline', signe: 'checkmark', en_cours: 'checkmark', cloture: 'checkmark', annule: 'close',
};

/** En-tête : retour rond, « CONTRAT » + référence en mono, pastille noire du statut (sans vert). */
export function ContractHeader({ numero, status, onBack }: { numero: string; status: ContractStatus; onBack: () => void }) {
  const { t } = useLanguage();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={t('common.back')} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: Brand.white, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="chevron-back" size={22} color={Brand.graphite} />
      </Pressable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <MicroLabel color={Palette.textSecondary} size={11} track={0.12}>{t('contract.detail.label')}</MicroLabel>
        <HText style={{ fontFamily: 'Courier', fontSize: 17, fontWeight: '700' }} color={Brand.graphite} numberOfLines={1}>{numero}</HText>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40, borderRadius: 20, paddingHorizontal: 12, backgroundColor: Brand.graphite }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: Brand.white, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={STATUS_ICON[status]} size={14} color={Brand.graphite} />
        </View>
        <HText weight="bold" size={12} color={Brand.white}>{t(`contract.status.${status}`).toUpperCase()}</HText>
      </View>
    </View>
  );
}

function Notch({ side }: { side: 'left' | 'right' }) {
  return <View style={{ position: 'absolute', top: -13, [side]: -13, width: 26, height: 26, borderRadius: 13, backgroundColor: PAGE_BG }} />;
}

export type TicketProps = {
  photoPath: string | null; vehicleName: string; plate: string; customerName: string; start: string; end: string; days: number;
  total: number | null; caution: number | null; showAmounts: boolean;
};

/** Le billet : photo + véhicule + plaque, client, période façon billet d'avion, perforation, puis prix et caution. */
export function ContractTicket(p: TicketProps) {
  const { t } = useLanguage();
  const { data: url } = useSignedUrl(VEHICLE_PHOTOS_BUCKET, p.photoPath ?? undefined);
  const [failed, setFailed] = useState<string | null>(null);
  const hasPhoto = !!p.photoPath && !!url && failed !== url;
  const initials = p.customerName.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');
  return (
    <View style={{ marginHorizontal: 16, borderRadius: 30, backgroundColor: INK, overflow: 'hidden' }}>
      <View style={{ height: 150 }}>
        <Image source={hasPhoto ? { uri: url } : DEFAULT_VEHICLE_IMAGE} resizeMode="cover" onError={() => url && setFailed(url)} style={{ width: '100%', height: '100%' }} />
        <Svg style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }} width="100%" height={110}>
          <Defs>
            <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={INK} stopOpacity={0} />
              <Stop offset="1" stopColor={INK} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="110" fill="url(#fade)" />
        </Svg>
        <View style={{ position: 'absolute', left: 20, right: 20, bottom: 6, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <MicroLabel color="rgba(255,255,255,0.6)" size={11} track={0.12}>{t('contract.detail.vehicle')}</MicroLabel>
            <HText font="display" weight="bold" size={20} color={Brand.white} numberOfLines={2}>{p.vehicleName}</HText>
          </View>
          <CompactPlate plate={p.plate} />
        </View>
      </View>

      <View style={{ paddingHorizontal: 20, paddingTop: 14, gap: 18 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: '#32393C', alignItems: 'center', justifyContent: 'center' }}>
            <HText font="display" weight="bold" size={16} color={Brand.white}>{initials}</HText>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <MicroLabel color="rgba(255,255,255,0.6)" size={11} track={0.12}>{t('contract.detail.client')}</MicroLabel>
            <HText weight="bold" size={17} color={Brand.white} numberOfLines={2}>{p.customerName}</HText>
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flexShrink: 0 }}>
            <MicroLabel color="rgba(255,255,255,0.6)" size={11} track={0.12}>{t('contract.detail.depart')}</MicroLabel>
            <HText font="display" weight="bold" size={26} color={Brand.white}>{dayMonth(p.start)}</HText>
            <HText size={12} color="rgba(255,255,255,0.6)">{yearTime(p.start)}</HText>
          </View>
          <View style={{ flex: 1, alignItems: 'center', gap: 6 }}>
            <View style={{ borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: 'rgba(236,122,69,0.18)' }}>
              <HText weight="bold" size={12} color="#EC7A45">{t('contract.detail.days', { count: p.days })}</HText>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', width: '100%', paddingHorizontal: 6 }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.5)' }} />
              <View style={{ flex: 1, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.35)', marginHorizontal: 4 }} />
              <Ionicons name="chevron-forward" size={12} color="#EC7A45" />
            </View>
          </View>
          <View style={{ flexShrink: 0, alignItems: 'flex-end' }}>
            <MicroLabel color="rgba(255,255,255,0.6)" size={11} track={0.12}>{t('contract.detail.retour')}</MicroLabel>
            <HText font="display" weight="bold" size={26} color={Brand.white}>{dayMonth(p.end)}</HText>
            <HText size={12} color="rgba(255,255,255,0.6)">{yearTime(p.end)}</HText>
          </View>
        </View>
      </View>

      <View style={{ marginTop: 18, height: 1 }}>
        <View style={{ marginHorizontal: 20, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.25)' }} />
        <Notch side="left" />
        <Notch side="right" />
      </View>

      {p.showAmounts ? (
        <View style={{ flexDirection: 'row', paddingHorizontal: 20, paddingVertical: 16 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <HText size={12} color="rgba(255,255,255,0.6)">{t('locations.prixTotal')}</HText>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
              <HText font="display" weight="bold" size={24} color={Brand.white}>{money(p.total)}</HText>
              <HText size={12} color="rgba(255,255,255,0.6)">MAD</HText>
            </View>
          </View>
          <View style={{ width: 1, backgroundColor: 'rgba(255,255,255,0.15)', marginHorizontal: 14 }} />
          <View style={{ flex: 1, gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Ionicons name="lock-closed-outline" size={12} color="rgba(255,255,255,0.6)" />
              <HText size={12} color="rgba(255,255,255,0.6)" style={{ flexShrink: 1 }}>{t('locations.cautionBlocked')}</HText>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
              <HText font="display" weight="bold" size={24} color={Brand.white}>{money(p.caution)}</HText>
              <HText size={12} color="rgba(255,255,255,0.6)">MAD</HText>
            </View>
          </View>
        </View>
      ) : <View style={{ height: 16 }} />}
    </View>
  );
}

function SignatureCard({ label, name, children }: { label: string; name: string; children: React.ReactNode }) {
  return (
    <View style={{ flex: 1, borderRadius: 20, backgroundColor: '#F7F7F6', borderWidth: 1, borderColor: Palette.border, padding: 12, gap: 8 }}>
      <View style={{ height: 90, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>{children}</View>
      <View style={{ borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: Palette.border }} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 6 }}>
        <HText weight="bold" size={12} color={Brand.graphite}>{label}</HText>
        <HText size={12} color={Palette.textSecondary} numberOfLines={1} style={{ flexShrink: 1 }}>{name}</HText>
      </View>
    </View>
  );
}

/** Carte blanche « Signatures » : titre, pastille « Signé le … », deux cartes claires. */
export function SignaturesCard({ signedLine, clientName, agencyName, client, agency }: { signedLine: string | null; clientName: string; agencyName: string; client: React.ReactNode; agency: React.ReactNode | null }) {
  const { t } = useLanguage();
  return (
    <View style={{ marginHorizontal: 16, borderRadius: 28, backgroundColor: Brand.white, borderWidth: 1, borderColor: Palette.border, padding: 16, gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <HText font="display" weight="bold" size={20} color={Brand.graphite}>{t('contract.sign.signatures')}</HText>
        {signedLine ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 16, paddingHorizontal: 10, minHeight: 32, backgroundColor: '#F0F0EE', flexShrink: 1 }}>
            <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: Brand.graphite, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="checkmark" size={12} color={Brand.white} /></View>
            <HText size={12} weight="bold" color={Brand.graphite} style={{ flexShrink: 1 }}>{signedLine}</HText>
          </View>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <SignatureCard label={t('contract.sign.clientLabel')} name={clientName}>{client}</SignatureCard>
        {agency ? <SignatureCard label={t('contract.sign.agencyLabel')} name={agencyName}>{agency}</SignatureCard> : null}
      </View>
    </View>
  );
}

/** Bouton noir plein : l'icône tourne pendant la génération. */
export function BlackButton({ label, onPress, busy, disabled }: { label: string; onPress: () => void; busy: boolean; disabled?: boolean }) {
  const [spin] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!busy) { spin.setValue(0); return undefined; }
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [busy, spin]);
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} accessibilityRole="button" accessibilityState={{ disabled: !!disabled || busy, busy }}
      style={{ marginHorizontal: 16, minHeight: 56, borderRadius: 22, backgroundColor: Brand.graphite, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10, opacity: disabled ? 0.5 : 1 }}>
      <Animated.View style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>
        <Ionicons name="refresh" size={18} color={Brand.white} />
      </Animated.View>
      <HText weight="bold" size={16} color={Brand.white} style={{ flexShrink: 1 }}>{label}</HText>
    </Pressable>
  );
}
