// Briques visuelles de la page « billet en retard » : uniquement du dessin (aucune donnée, aucun appel serveur).
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Image, Pressable, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Brand, Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { CompactPlate } from '@/features/rentals/booking/ui';
import { useSignedUrl } from '@/features/storage/hooks';
import { VEHICLE_PHOTOS_BUCKET } from '@/features/vehicles/api';
import { DEFAULT_VEHICLE_IMAGE } from '@/features/vehicles/vehicle-image';

export const TICKET_BG = '#212528';
const MUTED = '#9AA4A8';
const ORANGE = '#CA531D';
const ORANGE_LIGHT = '#EC7A45';
const STRIPE_W = 14;

/** Compte de 0 à `target` (ou valeur directe si « réduire les animations »). */
export function useCountUp(target: number, ms = 1300): number {
  const reduce = useReducedMotion();
  const [value, setValue] = useState(reduce ? target : 0);
  useEffect(() => {
    if (reduce) return;
    const start = Date.now();
    const id = setInterval(() => {
      const k = Math.min(1, (Date.now() - start) / ms);
      setValue(target * (1 - Math.pow(1 - k, 3)));
      if (k >= 1) clearInterval(id);
    }, 32);
    return () => clearInterval(id);
  }, [target, ms, reduce]);
  return reduce ? target : value;
}

/** Point qui émet une onde (désactivée si « réduire les animations »). */
export function PulseDot({ size, color, ring = ORANGE_LIGHT, border }: { size: number; color: string; ring?: string; border?: { width: number; color: string } }) {
  const reduce = useReducedMotion();
  const k = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    k.value = withRepeat(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), -1, false);
  }, [k, reduce]);
  const wave = useAnimatedStyle(() => ({ opacity: 0.7 * (1 - k.value), transform: [{ scale: 1 + (10 / size) * 2 * k.value }] }));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {reduce ? null : <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size, borderRadius: size / 2, backgroundColor: ring }, wave]} />}
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, borderWidth: border?.width ?? 0, borderColor: border?.color }} />
    </View>
  );
}

/** Hachures orange qui défilent (frise du retard). */
function Stripes() {
  const reduce = useReducedMotion();
  const x = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    x.value = withRepeat(withTiming(-STRIPE_W * 2, { duration: 1000, easing: Easing.linear }), -1, false);
  }, [x, reduce]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View style={{ flex: 1, height: 6, overflow: 'hidden' }}>
      <Animated.View style={[{ flexDirection: 'row', width: '200%', height: 6 }, style]}>
        {Array.from({ length: 60 }, (_, i) => <View key={i} style={{ width: STRIPE_W, height: 6, backgroundColor: i % 2 ? ORANGE_LIGHT : ORANGE, transform: [{ skewX: '-35deg' }] }} />)}
      </Animated.View>
    </View>
  );
}

/** Reflet qui traverse un bouton toutes les 3 s. */
export function Shine() {
  const reduce = useReducedMotion();
  const x = useSharedValue(-80);
  useEffect(() => {
    if (reduce) return;
    x.value = withRepeat(withSequence(withTiming(380, { duration: 1900, easing: Easing.inOut(Easing.quad) }), withTiming(380, { duration: 1100 }), withTiming(-80, { duration: 0 })), -1, false);
  }, [x, reduce]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { skewX: '-20deg' }] }));
  if (reduce) return null;
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 60 }, style]}>
      <Svg width="60" height="100%"><Defs><LinearGradient id="shine" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor="#fff" stopOpacity="0" /><Stop offset="0.5" stopColor="#fff" stopOpacity="0.28" /><Stop offset="1" stopColor="#fff" stopOpacity="0" /></LinearGradient></Defs><Rect width="60" height="200" fill="url(#shine)" /></Svg>
    </Animated.View>
  );
}

function Ring({ percent }: { percent: number }) {
  const p = useCountUp(Math.min(100, Math.max(0, percent)));
  const c = 2 * Math.PI * 21;
  return (
    <View style={{ width: 52, height: 52 }}>
      <Svg width={52} height={52} viewBox="0 0 52 52">
        <Circle cx={26} cy={26} r={21} fill="none" stroke="#343B3E" strokeWidth={5} />
        <Circle cx={26} cy={26} r={21} fill="none" stroke={ORANGE_LIGHT} strokeWidth={5} strokeLinecap="round" strokeDasharray={`${(p / 100) * c} ${c}`} transform="rotate(-90 26 26)" />
      </Svg>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
        <HText weight="bold" size={12} color={Brand.white}>{`${Math.round(percent)} %`}</HText>
      </View>
    </View>
  );
}

export type TicketCost = {
  feeLabel: string; feeValue: string | null; feeSub: string | null;
  totalLabel: string; totalValue: string; totalSub: string;
  cautionLabel: string | null; cautionValue: string | null; coverage: number | null; coversLabel: string | null;
};

export type TicketCardProps = {
  photoPath: string | null; vehicleName: string; plate: string; vehicleId: string; vehicleOpenLabel: string;
  days: number; unitWord: string; overdueSince: string; dueShort: string; dueText: string;
  rentedShare: number; rentedLabel: string; todayLabel: string;
  cost: TicketCost | null; notes: string[];
};

/** Le billet : photo, retard en grand, frise, perforation, coûts. */
export function TicketCard(p: TicketCardProps) {
  const { data: url } = useSignedUrl(VEHICLE_PHOTOS_BUCKET, p.photoPath ?? undefined);
  const [failed, setFailed] = useState<string | null>(null);
  const hasPhoto = !!p.photoPath && !!url && failed !== url;
  const shown = useCountUp(p.days);
  const share = Math.min(0.6, Math.max(0.06, p.rentedShare));
  return (
    <View style={{ shadowColor: '#202527', shadowOpacity: 0.28, shadowRadius: 26, shadowOffset: { width: 0, height: 20 }, elevation: 12 }}>
      <View style={{ borderTopLeftRadius: 30, borderTopRightRadius: 30, backgroundColor: TICKET_BG, overflow: 'hidden' }}>
        <View style={{ height: 196 }} accessible accessibilityRole="image" accessibilityLabel={p.vehicleName}>
          <Image source={hasPhoto ? { uri: url } : DEFAULT_VEHICLE_IMAGE} resizeMode="cover" onError={() => url && setFailed(url)} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, width: '100%', height: '100%' }} />
          <Svg style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} width="100%" height="100%" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><Stop offset="0.5" stopColor={TICKET_BG} stopOpacity="0" /><Stop offset="1" stopColor={TICKET_BG} stopOpacity="1" /></LinearGradient>
              <RadialGradient id="glow" cx="50%" cy="100%" rx="60%" ry="45%"><Stop offset="0" stopColor={ORANGE} stopOpacity="0.55" /><Stop offset="1" stopColor={ORANGE} stopOpacity="0" /></RadialGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#glow)" />
            <Rect width="100%" height="100%" fill="url(#fade)" />
          </Svg>
          <View style={{ position: 'absolute', start: 16, top: 16, gap: 7 }}>
            <HText font="display" weight="bold" size={16} color={Brand.white}>{p.vehicleName}</HText>
            <CompactPlate plate={p.plate} />
          </View>
          <Pressable onPress={() => router.push({ pathname: '/flotte/[id]', params: { id: p.vehicleId } })} accessibilityRole="button" accessibilityLabel={`${p.vehicleName}, ${p.vehicleOpenLabel}`}
            style={{ position: 'absolute', end: 14, top: 14, minHeight: 34, borderRadius: 17, paddingHorizontal: 12, backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <HText weight="semibold" size={12} color={Brand.white}>{p.vehicleOpenLabel}</HText>
            <Ionicons name="chevron-forward" size={12} color={Brand.white} />
          </Pressable>
        </View>

        <View style={{ paddingHorizontal: 20, marginTop: -24, flexDirection: 'row', alignItems: 'flex-end', gap: 12 }} accessible accessibilityLabel={`${p.days} ${p.unitWord} ${p.overdueSince}`}>
          <HText font="display" weight="bold" size={104} color={ORANGE_LIGHT} style={{ lineHeight: 96, letterSpacing: -4 }}>{String(Math.round(shown))}</HText>
          <View style={{ flex: 1, gap: 8, paddingBottom: 4 }}>
            <View>
              <HText font="display" weight="bold" size={20} color={Brand.white}>{p.unitWord}</HText>
              <HText font="display" weight="bold" size={20} color={Brand.white}>{p.overdueSince}</HText>
            </View>
            <HText size={12} color={MUTED}>{`${p.dueShort} `}<HText weight="bold" size={12} color={Brand.white}>{p.dueText}</HText></HText>
          </View>
        </View>

        <View style={{ paddingTop: 22, paddingBottom: 26, paddingHorizontal: 20, gap: 9 }}>
          <View style={{ height: 14, justifyContent: 'center' }}>
            <View style={{ position: 'absolute', left: 0, right: 0, height: 6, borderRadius: 3, flexDirection: 'row', overflow: 'hidden' }}>
              <View style={{ width: `${share * 100}%`, backgroundColor: '#8C979B' }} />
              <Stripes />
            </View>
            <View style={{ position: 'absolute', left: 0, width: 10, height: 10, borderRadius: 5, backgroundColor: TICKET_BG, borderWidth: 2, borderColor: '#8C979B' }} />
            <View style={{ position: 'absolute', left: `${share * 100}%`, marginLeft: -9, width: 18, height: 18, borderRadius: 9, backgroundColor: Brand.white, borderWidth: 3, borderColor: TICKET_BG }} />
            <View style={{ position: 'absolute', end: -3 }}><PulseDot size={14} color={ORANGE_LIGHT} border={{ width: 3, color: TICKET_BG }} /></View>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <HText weight="bold" size={10} color={MUTED} style={{ letterSpacing: 0.6 }}>{p.rentedLabel}</HText>
            <HText weight="bold" size={10} color={ORANGE_LIGHT} style={{ letterSpacing: 0.6 }}>{p.todayLabel}</HText>
          </View>
        </View>
      </View>

      <View style={{ height: 24, backgroundColor: TICKET_BG }}>
        <View style={{ position: 'absolute', left: -12, top: 0, width: 24, height: 24, borderRadius: 12, backgroundColor: Palette.background }} />
        <View style={{ position: 'absolute', right: -12, top: 0, width: 24, height: 24, borderRadius: 12, backgroundColor: Palette.background }} />
        <View style={{ position: 'absolute', left: 22, right: 22, top: 11, borderTopWidth: 2, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.14)' }} />
      </View>

      <View style={{ borderBottomLeftRadius: 30, borderBottomRightRadius: 30, backgroundColor: TICKET_BG, paddingTop: 8, paddingBottom: 20, paddingHorizontal: 18 }}>
        {p.cost ? (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {p.cost.feeValue !== null ? (
              <View style={{ flex: 1, gap: 4, paddingEnd: 10 }}>
                <HText size={11} color={MUTED}>{p.cost.feeLabel}</HText>
                <HText font="display" weight="bold" size={22} color={ORANGE_LIGHT}>{p.cost.feeValue}</HText>
                {p.cost.feeSub ? <HText size={10} color={MUTED}>{p.cost.feeSub}</HText> : null}
              </View>
            ) : null}
            <View style={{ flex: 1, gap: 4, paddingHorizontal: 10, borderStartWidth: p.cost.feeValue !== null ? 1 : 0, borderStartColor: 'rgba(255,255,255,0.08)' }}>
              <HText size={11} color={MUTED}>{p.cost.totalLabel}</HText>
              <HText font="display" weight="bold" size={22} color={Brand.white}>{p.cost.totalValue}</HText>
              <HText size={10} color={MUTED}>{p.cost.totalSub}</HText>
            </View>
            {p.cost.coverage !== null && p.cost.cautionValue ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, paddingStart: 12, borderStartWidth: 1, borderStartColor: 'rgba(255,255,255,0.08)' }}>
                <Ring percent={p.cost.coverage} />
                <View style={{ gap: 3 }}>
                  <HText size={11} color={MUTED}>{p.cost.cautionLabel}</HText>
                  <HText weight="bold" size={15} color={Brand.white}>{p.cost.cautionValue}</HText>
                  <HText size={10} color={ORANGE_LIGHT}>{p.cost.coversLabel}</HText>
                </View>
              </View>
            ) : null}
          </View>
        ) : p.notes.length > 0 ? (
          <View style={{ gap: 6 }}>{p.notes.map((n) => <HText key={n} weight="semibold" size={14} color={Brand.white}>{n}</HText>)}</View>
        ) : null}
      </View>
    </View>
  );
}

/** Avatar avec anneau dégradé orange. */
export function GradientAvatar({ initials }: { initials: string }) {
  return (
    <View style={{ width: 58, height: 58 }}>
      <Svg width={58} height={58} style={{ position: 'absolute' }}>
        <Defs><LinearGradient id="ava" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={ORANGE} /><Stop offset="0.55" stopColor={ORANGE_LIGHT} /><Stop offset="1" stopColor="#F6C9B3" /></LinearGradient></Defs>
        <Circle cx={29} cy={29} r={29} fill="url(#ava)" />
      </Svg>
      <View style={{ position: 'absolute', left: 3, top: 3, width: 52, height: 52, borderRadius: 26, backgroundColor: Brand.graphite, borderWidth: 2, borderColor: Brand.white, alignItems: 'center', justifyContent: 'center' }}>
        <HText font="display" weight="bold" size={18} color={Brand.white}>{initials}</HText>
      </View>
    </View>
  );
}

/** Petite tuile du dossier (icône, titre, détail, pastille ou flèche). */
export function DossierTile({ icon, title, sub, pill, chevron, onPress, children }: { icon: React.ComponentProps<typeof Ionicons>['name']; title: string; sub?: string; pill?: string; chevron?: boolean; onPress?: () => void; children?: ReactNode }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      style={{ width: '48.5%', minHeight: 124, borderRadius: 22, backgroundColor: Palette.card, borderWidth: 1, borderColor: '#E8EAEA', padding: 14, gap: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: '#F1F2F2', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={icon} size={18} color={Brand.graphite} />
        </View>
        {pill ? <View style={{ height: 22, borderRadius: 11, paddingHorizontal: 8, justifyContent: 'center', backgroundColor: '#FFF1EA' }}><HText weight="bold" size={10} color="#A8431A" style={{ letterSpacing: 0.4 }}>{pill}</HText></View> : null}
        {chevron ? <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#F4F4F3', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="chevron-forward" size={11} color={Brand.graphite} /></View> : null}
      </View>
      <View style={{ marginTop: 'auto', gap: 3 }}>
        <HText weight="bold" size={14}>{title}</HText>
        {sub ? <HText size={12} color={Palette.textSecondary} style={{ lineHeight: 16 }}>{sub}</HText> : null}
      </View>
      {children}
    </Pressable>
  );
}

/** Bouton rond sombre à contour dégradé orange (BIBIP). */
export function GradientRingButton({ onPress, label, hint, icon }: { onPress: () => void; label: string; hint?: string; icon: React.ComponentProps<typeof Ionicons>['name'] }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} style={{ width: 44, height: 44 }}>
      <Svg width={44} height={44} style={{ position: 'absolute' }}>
        <Defs><LinearGradient id="ring" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={ORANGE} /><Stop offset="0.5" stopColor={ORANGE_LIGHT} /><Stop offset="1" stopColor={Brand.graphite} /></LinearGradient></Defs>
        <Circle cx={22} cy={22} r={22} fill="url(#ring)" />
      </Svg>
      <View style={{ position: 'absolute', left: 2, top: 2, width: 40, height: 40, borderRadius: 20, backgroundColor: Brand.graphite, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={18} color={ORANGE_LIGHT} />
      </View>
    </Pressable>
  );
}
