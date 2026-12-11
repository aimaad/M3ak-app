import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { Palette, Brand } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { saveAvenantSignature } from '@/features/signatures/api';
import { buildSignature, isSignatureDrawn } from '@/features/signatures/signature';
import { SignaturePad } from '@/features/signatures/signature-pad';
import { useSigningLock } from '@/features/signatures/use-signing-lock';
import { useAgencyDetails, useMyAgency, useMyProfile } from '@/features/agency/hooks';
import { useCustomer } from '@/features/customers/hooks';
import { useRental } from '@/features/rentals/hooks';
import { useVehicle } from '@/features/vehicles/hooks';
import { useLanguage } from '@/i18n/use-language';

import { buildAndUploadAvenantPdf } from './avenant-document';

import { useSignAvenantAtReturn } from './hooks';
import type { Avenant } from './model';

const TZ = 'Africa/Casablanca';

/**
 * Signature, au retour, de l'avenant accepté à distance : le client signe sur le téléphone de l'employé (mode client).
 * Un avenant à la fois ; la clôture de la location reste bloquée tant qu'il en reste un à signer.
 */
export function AvenantSignatureCard({ rentalId, agencyId, avenant, onSigned }: { rentalId: string; agencyId: string; avenant: Avenant; onSigned?: () => void }) {
  const { t, language } = useLanguage();
  const locale = language === 'ar' ? 'ar-MA' : 'fr-FR';
  const sign = useSignAvenantAtReturn(rentalId);
  const { data: rental } = useRental(rentalId);
  const { data: customer } = useCustomer(rental?.customerId);
  const { data: vehicle } = useVehicle(rental?.vehicleId);
  const agencyQuery = useMyAgency();
  const details = useAgencyDetails(agencyQuery.data?.agencyId);
  const profile = useMyProfile(agencyQuery.data?.agencyId);
  const [paths, setPaths] = useState<string[]>([]);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [drawing, setDrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useSigningLock(drawing);
  const handleDrawing = useCallback((v: boolean) => setDrawing(v), []);
  const handlePad = useCallback((p: string[], s: { width: number; height: number }) => { setPaths(p); setSize(s); }, []);
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ });

  async function submit() {
    if (!isSignatureDrawn(paths) || size.width <= 0) return;
    setBusy(true);
    setError(false);
    try {
      const path = await saveAvenantSignature(agencyId, rentalId, buildSignature(paths, size.width, size.height));
      await sign.mutateAsync({ avenantId: avenant.id, signaturePath: path });
      // Nouvelle version scellée de l'avenant (signature + heure du serveur) ; l'ancienne reste dans l'historique.
      // Un échec ne bloque pas la clôture : 3 essais automatiques, puis la carte « Document à refaire » prévient le gérant.
      void buildAndUploadAvenantPdf({
        avenantId: avenant.id, agencyId, rentalId, rentalNumero: rental?.numero ?? '', customerName: customer?.nomComplet ?? '',
        vehicleLabel: vehicle ? `${vehicle.marque} ${vehicle.modele}` : '', plate: vehicle?.immatriculation ?? '', agencyName: agencyQuery.data?.agencyName ?? '',
        details: details.data, employeeFirstName: profile.data?.nomComplet?.split(' ')[0] ?? null, supersede: true,
      }).catch(() => undefined);
      setPaths([]);
      onSigned?.();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: '#E2E4E5', padding: 16, gap: 10 }}>
      <View style={{ backgroundColor: '#202527', borderRadius: 12, paddingVertical: 8, paddingHorizontal: 12 }} accessibilityRole="alert">
        <HText weight="bold" size={13} color="#FFFFFF">{t('contract.sign.clientMode')}</HText>
      </View>
      <HText weight="bold" size={15}>{t('locations.extend.atReturn.title', { numero: avenant.numero })}</HText>
      <HText size={13} color={Palette.textSecondary}>{t('locations.extend.atReturn.body', { to: day(avenant.newEnd), days: avenant.extraDays, date: day(avenant.agreedAt) })}</HText>
      {avenant.amount !== null ? <HText weight="bold" size={15}>{`${Math.round(avenant.amount).toLocaleString('fr-FR')} MAD`}</HText> : null}
      <View style={{ height: 150 }}>
        <SignaturePad height={150} clearLabel={t('profil.signature.clear')} placeholder={t('contract.sign.padPlaceholder')} onChange={handlePad} onDrawingChange={handleDrawing} />
      </View>
      {error ? <HText size={13} color={Palette.error}>{t('locations.extend.atReturn.error')}</HText> : null}
      <Pressable onPress={() => void submit()} disabled={busy || !isSignatureDrawn(paths)} accessibilityRole="button"
        style={{ height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.orange, opacity: busy || !isSignatureDrawn(paths) ? 0.5 : 1 }}>
        {busy ? <ActivityIndicator color="#FFFFFF" /> : <HText weight="bold" size={15} color="#FFFFFF">{t('locations.extend.atReturn.confirm')}</HText>}
      </Pressable>
    </View>
  );
}
