import { EvidenceSyncBootstrap } from '@/features/inspections/evidence-sync-bootstrap';
import { SwipeBackEdges } from '@/components/swipe-back';
import '@/global.css';
import '@/i18n';

import {
  Cairo_400Regular,
  Cairo_500Medium,
  Cairo_600SemiBold,
  Cairo_700Bold,
  useFonts,
} from '@expo-google-fonts/cairo';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import {
  Montserrat_500Medium,
  Montserrat_600SemiBold,
  Montserrat_700Bold,
} from '@expo-google-fonts/montserrat';
import {
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DefaultTheme, router, Stack, ThemeProvider, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useReducedMotion } from 'react-native-reanimated';
import type { ReactNode } from 'react';

import { DesktopShell } from '@/components/desktop-shell';
import { LanguageHandle } from '@/components/language-handle';
import { UndoProvider } from '@/components/undo-toast';
import { initChatJobsPersistence } from '@/features/chat/chat-jobs-storage';
import { useAgencyAccess } from '@/features/agency/hooks';
import { SessionProvider, useSession } from '@/features/auth/session-context';
import { OpeningGate } from '@/features/opening/opening-gate';
import { armOpening } from '@/features/opening/opening-store';
import { useDesktopLayout } from '@/hooks/use-desktop-layout';
import { initLanguagePersistence } from '@/i18n/language-storage';
import { useLanguage } from '@/i18n/use-language';
import { NotificationsBootstrap } from '@/features/notifications/notifications-bootstrap';
import { useClearCacheOnUserChange } from '@/features/auth/use-clear-cache-on-user-change';
import { leaveToLogin } from '@/lib/navigation';
import { STACK_SCREEN_OPTIONS } from '@/lib/stack-options';

const PUBLIC_SEGMENTS = new Set(['login', 'signup', 'mot-de-passe-oublie']);

/**
 * Renvoie vers /login dès que la session disparaît (déconnexion, expiration),
 * quel que soit l'écran affiché au moment où ça arrive.
 */
function AuthGate({ children }: { children: ReactNode }) {
  const { session, isLoading, configError } = useSession();
  const segments = useSegments();

  // Données du compte précédent : jamais montrées à la personne qui se connecte ensuite sur le même téléphone.
  useClearCacheOnUserChange(session?.user.id, isLoading);

  useEffect(() => {
    if (isLoading || configError) return;
    const onPublicScreen = PUBLIC_SEGMENTS.has(segments[0] ?? '');
    if (!session && !onPublicScreen) {
      leaveToLogin();
    }
  }, [session, isLoading, configError, segments]);

  return children;
}

/**
 * Ferme l'application dès que l'accès de l'agence est expiré ou suspendu (le serveur refuse déjà
 * toutes les données ; ici on affiche simplement l'écran explicatif).
 */
function AccessGate({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const access = useAgencyAccess();
  const segments = useSegments();
  const onBlockedScreen = segments[0] === 'acces-bloque';

  useEffect(() => {
    if (!session || !access.data) return;
    if (!access.data.hasAccess && !onBlockedScreen) {
      router.replace('/acces-bloque');
    }
  }, [session, access.data, onBlockedScreen]);

  return children;
}

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Cairo_400Regular,
    Cairo_500Medium,
    Cairo_600SemiBold,
    Cairo_700Bold,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    Montserrat_500Medium,
    Montserrat_600SemiBold,
    Montserrat_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
  });

  // Vidéo d'ouverture : armée à chaque lancement à froid, avant le premier affichage (sauf animations réduites / écran
  // « bureau »). Un rideau noir plein écran prend le relais du splash, puis la vidéo se joue.
  // Questions du chat restées en suspens à la fermeture de l'app : remises dans leur conversation, à relancer.
  useEffect(() => {
    void initChatJobsPersistence();
  }, []);
  // Langue choisie (FR / العربية) : retrouvée à chaque démarrage ; le sens de lecture suit la langue tout de suite.
  useEffect(() => {
    void initLanguagePersistence();
  }, []);
  const { language } = useLanguage();
  const reduceMotion = useReducedMotion();
  const desktop = useDesktopLayout();
  useState(() => {
    armOpening({ reduceMotion, disabled: desktop });
    return null;
  });

  useEffect(() => {
    if (fontsLoaded) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded]);

  if (!fontsLoaded) {
    return null;
  }

  // GestureHandlerRootView : requis par les gestes (glisser pour supprimer dans l'historique du chat).
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <View style={{ flex: 1, direction: language === 'ar' ? 'rtl' : 'ltr' }}>
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <ThemeProvider value={DefaultTheme}>
          <AuthGate>
            <AccessGate>
              <UndoProvider>
                <OpeningGate>
                  <DesktopShell>
                    <Stack screenOptions={STACK_SCREEN_OPTIONS} />
                  </DesktopShell>
                  <LanguageHandle />
                </OpeningGate>
                <SwipeBackEdges />
                <NotificationsBootstrap />
                <EvidenceSyncBootstrap />
              </UndoProvider>
            </AccessGate>
          </AuthGate>
        </ThemeProvider>
      </SessionProvider>
    </QueryClientProvider>
    </View>
    </GestureHandlerRootView>
  );
}
