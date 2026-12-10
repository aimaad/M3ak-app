import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { ScreenHeader } from '@/components/screen-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Palette } from '@/constants/theme';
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
    <ThemedView className="flex-1">
      {/* Le glissement « retour » (iOS) est désactivé : il se déclenchait en signant près du bord. */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      <SafeAreaView className="w-full flex-1" edges={['top', 'left', 'right', 'bottom']}>
        <ScreenHeader title={t('profil.signature.title')} showBack />
        {profileQuery.isLoading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator color={Palette.primary} />
          </View>
        ) : (
          <View className="flex-1 gap-4 px-6 pb-6">
            <ThemedText type="default" themeColor="textSecondary">
              {t('profil.signature.help')}
            </ThemedText>
            <SignaturePad
              clearLabel={t('profil.signature.clear')}
              placeholder={t('profil.signature.placeholder')}
              onChange={handleChange}
              onDrawingChange={handleDrawing}
            />
            {paths.length > 0 && !canSave ? (
              <ThemedText type="small" style={{ color: Palette.warning }}>
                {t('profil.signature.tooShort')}
              </ThemedText>
            ) : null}
            {error ? (
              <ThemedText type="small" style={{ color: Palette.error }}>
                {error}
              </ThemedText>
            ) : null}
            <Button label={t('profil.signature.save')} onPress={handleSave} disabled={!canSave || save.isPending} loading={save.isPending} />
          </View>
        )}
      </SafeAreaView>
    </ThemedView>
  );
}
