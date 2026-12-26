import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedView } from '@/components/themed-view';
import { Palette } from '@/constants/theme';
import { HText } from '@/features/dashboard/home-ui';
import { BlackButton, Card, PageHeader } from '@/features/profile/profile-ui';
import { useMyAgency, useMyProfile } from '@/features/agency/hooks';
import { useSaveMySignature } from '@/features/signatures/hooks';
import { buildSignature, isSignatureDrawn } from '@/features/signatures/signature';
import { SignaturePad } from '@/features/signatures/signature-pad';
import { useLanguage } from '@/i18n/use-language';
import { safeBack } from '@/lib/navigation';

/** Petit écran pour tracer sa signature au doigt ; elle est ensuite collée automatiquement sur les contrats. */
export default function MaSignatureScreen() {
  const { t } = useLanguage();
  const agencyQuery = useMyAgency();
  const agencyId = agencyQuery.data?.agencyId;
  const profileQuery = useMyProfile(agencyId);
  const save = useSaveMySignature(agencyId);

  const [paths, setPaths] = useState<string[]>([]);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [drawing, setDrawing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDrawing = useCallback((value: boolean) => setDrawing(value), []);

  const handleChange = useCallback((next: string[], nextSize: { width: number; height: number }) => {
    setPaths(next);
    setSize(nextSize);
  }, []);

  // Pendant le tracé, le bouton « retour » (Android) est ignoré.
  useEffect(() => {
    if (!drawing) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, [drawing]);

  const canSave = isSignatureDrawn(paths) && size.width > 0;

  async function handleSave() {
    if (!profileQuery.data || !canSave) return;
    setError(null);
    try {
      await save.mutateAsync({ memberId: profileQuery.data.id, signature: buildSignature(paths, size.width, size.height) });
      Alert.alert(t('common.appName'), t('profil.signature.saved'), [{ text: t('profil.signature.ok'), onPress: () => safeBack() }]);
    } catch {
      setError(t('profil.signature.saveError'));
    }
  }

  return (
    <ThemedView className="flex-1" style={{ backgroundColor: '#F2F2F0' }}>
      {/* Le glissement « retour » (iOS) est désactivé : il se déclenchait en signant près du bord. */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right', 'bottom']}>
        <PageHeader title={t('profil.signature.title')} />
        {profileQuery.isLoading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color={Palette.primary} />
          </View>
        ) : (
          <View style={{ flex: 1, gap: 14, paddingHorizontal: 20, paddingBottom: 16 }}>
            <HText size={14} color={Palette.textSecondary}>{t('profil.signature.help')}</HText>
            <Card gap={10}>
              <SignaturePad
                height={280}
                clearLabel={t('profil.signature.clear')}
                placeholder={t('profil.signature.placeholder')}
                onChange={handleChange}
                onDrawingChange={handleDrawing}
              />
            </Card>
            {paths.length > 0 && !canSave ? <HText size={13} color="#A8431A">{t('profil.signature.tooShort')}</HText> : null}
            {error ? <HText size={13} color="#A8431A">{error}</HText> : null}
            <View style={{ flex: 1 }} />
            <BlackButton label={t('profil.signature.save')} onPress={handleSave} disabled={!canSave} loading={save.isPending} />
          </View>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}
