import { Stack } from 'expo-router';

import { STACK_SCREEN_OPTIONS } from '@/lib/stack-options';

export default function Layout() {
  return <Stack screenOptions={STACK_SCREEN_OPTIONS} />;
}
