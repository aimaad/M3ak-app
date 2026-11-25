// Ajout d'un dommage À LA MAIN : on touche la zone sur la carte, on choisit le type et la gravité, puis le gros plan est obligatoire.
// Le dommage est marqué « manuel » dans les données et reste visible comme tel (propriétaire compris).
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Segmented } from '@/components/form';
import { ThemedText } from '@/components/themed-text';
import { Brand, Palette } from '@/constants/theme';
import { useLanguage } from '@/i18n/use-language';

import { DAMAGE_TYPES, MAP_ROWS, OTHER_ZONES } from './manual-damage-zones';
import { addManualFinding } from './v2-api';

type Gravite = 'leger' | 'modere' | 'grave';

export function ManualDamageScreen({ inspectionId, agencyId }: { inspectionId: string; agencyId: string }) {
  const { t } = useLanguage();
  const [zone, setZone] = useState<string | null>(null);
  const [type, setType] = useState<string | null>(null);
  const [gravite, setGravite] = useState<Gravite | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const zoneLabel = (z: string) => t(`inspection.analysis.zonesLabel.${z}`);

  const chip = (key: string, label: string, on: boolean, onPress: () => void) => (
    <Pressable key={key} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={{ paddingHorizontal: 12, paddingVertical: 10, borderRadius: 999, borderWidth: 1, borderColor: on ? Brand.orange : Palette.border, backgroundColor: on ? Brand.orange : 'transparent' }}>
      <ThemedText type="small" style={{ color: on ? '#fff' : undefined }}>{label}</ThemedText>
    </Pressable>
  );

  async function add() {
    if (!zone || !type || !gravite) return;
    setSaving(true);
    setError(false);
    try {
      const findingId = await addManualFinding(inspectionId, zone, type, gravite);
      // Le gros plan est obligatoire : on y va tout de suite (le retour ramène à la carte des dommages).
      router.replace({ pathname: '/inspection/gros-plan', params: { inspectionId, agencyId, findingId } });
    } catch {
      setError(true);
      setSaving(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
        <ThemedText type="subtitle">{t('inspectionManual.title')}</ThemedText>
        <ThemedText type="small">{t('inspectionManual.hint')}</ThemedText>
        <ThemedText type="smallBold" className="text-center">{t('inspectionManual.front')}</ThemedText>
        <View style={{ gap: 6 }}>
          {MAP_ROWS.map((row) => (
            <View key={row.join('-')} style={{ flexDirection: 'row', gap: 6 }}>
              {row.map((z) => {
                const on = zone === z;
                return (
                  <Pressable key={z} onPress={() => setZone(z)} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={zoneLabel(z)}
                    style={{ flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderRadius: 10, borderWidth: 1, borderColor: on ? Brand.orange : Palette.border, backgroundColor: on ? Brand.orange : Palette.card }}>
                    <ThemedText type="small" className="text-center" style={{ color: on ? '#fff' : undefined, fontSize: 11 }}>{zoneLabel(z)}</ThemedText>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
        <ThemedText type="smallBold" className="text-center">{t('inspectionManual.rear')}</ThemedText>
        <ThemedText type="small">{t('inspectionManual.otherZones')}</ThemedText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{OTHER_ZONES.map((z) => chip(z, zoneLabel(z), zone === z, () => setZone(z)))}</View>

        <ThemedText type="smallBold">{zone ? zoneLabel(zone) : t('inspectionManual.pickZone')}</ThemedText>
        <ThemedText type="small">{t('inspectionManual.type')}</ThemedText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{DAMAGE_TYPES.map((d) => chip(d, t(`inspectionManual.types.${d}`), type === d, () => setType(d)))}</View>
        <Segmented
          label={t('inspectionManual.gravity')}
          options={(['leger', 'modere', 'grave'] as const).map((g) => ({ value: g, label: t(`inspectionMap.gravite.${g}`) }))}
          value={gravite}
          onChange={setGravite}
        />
        <ThemedText type="small">{t('inspectionManual.closeupNote')}</ThemedText>
        {error ? <ThemedText type="small" style={{ color: '#C0392B' }}>{t('inspectionManual.error')}</ThemedText> : null}
        <Button label={t('inspectionManual.add')} loading={saving} loadingLabel={t('inspectionManual.adding')} disabled={!zone || !type || !gravite} disabledReason={!zone ? t('inspectionManual.pickZone') : undefined} onPress={() => void add()} />
      </ScrollView>
    </SafeAreaView>
  );
}
