import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { useRefreshOnFocus } from '../use-refresh-on-focus';

// Simule l'écran : chaque « focus » rappelle la fonction enregistrée par useFocusEffect.
const focusCallbacks: (() => void)[] = [];
jest.mock('expo-router', () => ({
  useFocusEffect: (callback: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useEffect } = require('react');
    useEffect(() => { focusCallbacks.push(callback); callback(); }, [callback]);
  },
}));

describe('rechargement des données quand l\'écran redevient visible', () => {
  it('pas de rechargement à la première ouverture ; rechargement des données listées aux suivantes', async () => {
    const client = new QueryClient();
    const spy = jest.spyOn(client, 'invalidateQueries').mockResolvedValue();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    await renderHook(() => useRefreshOnFocus([['vehicles'], ['rentals']]), { wrapper });
    expect(spy).not.toHaveBeenCalled();
    focusCallbacks[focusCallbacks.length - 1]();
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy).toHaveBeenCalledWith({ queryKey: ['vehicles'] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ['rentals'] });
  });
});
