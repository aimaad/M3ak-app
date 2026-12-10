import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { useClearCacheOnUserChange } from '../use-clear-cache-on-user-change';

const setup = () => {
  const client = new QueryClient();
  client.setQueryData(['customers'], [{ nom: 'Client de l\'agence A' }]);
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { client, wrapper };
};

describe('données en mémoire quand la personne connectée change', () => {
  it('démarrage de l\'application : rien n\'est vidé', async () => {
    const { client, wrapper } = setup();
    await renderHook(() => useClearCacheOnUserChange('user-a', false), { wrapper });
    expect(client.getQueryData(['customers'])).toBeDefined();
  });
  it('déconnexion : tout est vidé', async () => {
    const { client, wrapper } = setup();
    const hook = await renderHook(({ id }: { id: string | null }) => useClearCacheOnUserChange(id, false), { wrapper, initialProps: { id: 'user-a' as string | null } });
    expect(client.getQueryData(['customers'])).toBeDefined();
    await hook.rerender({ id: null });
    expect(client.getQueryData(['customers'])).toBeUndefined();
  });
  it('un autre utilisateur se connecte : les données du précédent ont disparu', async () => {
    const { client, wrapper } = setup();
    const hook = await renderHook(({ id }: { id: string | null }) => useClearCacheOnUserChange(id, false), { wrapper, initialProps: { id: 'user-a' as string | null } });
    await hook.rerender({ id: 'user-b' });
    expect(client.getQueryData(['customers'])).toBeUndefined();
  });
  it('chargement de la session : rien n\'est vidé tant que l\'identité n\'est pas connue', async () => {
    const { client, wrapper } = setup();
    const hook = await renderHook(({ id, loading }: { id: string | null; loading: boolean }) => useClearCacheOnUserChange(id, loading), { wrapper, initialProps: { id: null as string | null, loading: true } });
    expect(client.getQueryData(['customers'])).toBeDefined();
    await hook.rerender({ id: 'user-a', loading: false });
    expect(client.getQueryData(['customers'])).toBeDefined();
  });
});
