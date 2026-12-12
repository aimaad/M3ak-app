import { Stack } from 'expo-router';

import { STACK_SCREEN_OPTIONS } from '@/lib/stack-options';

export default function Layout() {
  return (
    <Stack screenOptions={STACK_SCREEN_OPTIONS}>
      {/* « Prolonger » : une feuille qui monte du bas de l'écran (et qu'on referme en la glissant vers le bas), pas une page. */}
      <Stack.Screen name="[id]/prolonger" options={{ presentation: 'modal', animation: 'slide_from_bottom', fullScreenGestureEnabled: false }} />
    </Stack>
  );
}
