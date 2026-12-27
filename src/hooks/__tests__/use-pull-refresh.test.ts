import { act, renderHook } from '@testing-library/react-native';

import { usePullRefresh } from '../use-pull-refresh';

describe('tirer pour rafraîchir', () => {
  it('le rond ne s\'affiche que pendant le rechargement demandé par l\'utilisateur', async () => {
    let done: () => void = () => undefined;
    const refetch = jest.fn(() => new Promise<void>((resolve) => { done = resolve; }));
    const { result } = await renderHook(() => usePullRefresh(refetch));
    expect(result.current.refreshing).toBe(false);
    await act(async () => { result.current.onRefresh(); });
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(result.current.refreshing).toBe(true);
    await act(async () => { done(); });
    expect(result.current.refreshing).toBe(false);
  });
  it('une erreur de rechargement referme quand même le rond', async () => {
    const { result } = await renderHook(() => usePullRefresh(() => Promise.reject(new Error('réseau'))));
    await act(async () => { result.current.onRefresh(); });
    expect(result.current.refreshing).toBe(false);
  });
});
