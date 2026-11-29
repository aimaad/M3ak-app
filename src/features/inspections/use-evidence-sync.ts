import NetInfo from '@react-native-community/netinfo';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { blockedCount, pendingCount } from './evidence-queue';
import { loadEvidenceQueue } from './evidence-queue-storage';
import { syncEvidenceNow } from './evidence-sync';

/** Envoi automatique : au démarrage de l'app, au retour du réseau, au retour au premier plan. Indique le nombre de photos en attente. */
export function useEvidenceSync(inspectionId: string | undefined, onSynced?: () => void) {
  const [pending, setPending] = useState(0);
  const [blocked, setBlocked] = useState(0);
  const [online, setOnline] = useState(true);

  const refresh = useCallback(async () => {
    const queue = await loadEvidenceQueue();
    setPending(inspectionId ? pendingCount(queue, inspectionId) : queue.length);
    setBlocked(inspectionId ? blockedCount(queue, inspectionId) : queue.filter((q) => q.blocked).length);
  }, [inspectionId]);

  const syncNow = useCallback(async () => {
    const state = await NetInfo.fetch();
    setOnline(state.isConnected !== false);
    if (state.isConnected === false) { await refresh(); return; }
    await syncEvidenceNow();
    await refresh();
    onSynced?.();
  }, [refresh, onSynced]);

  useEffect(() => {
    // Lecture asynchrone (file locale, réseau) : le setState a lieu après un await, pas dans le corps de l'effet.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void syncNow();
    const net = NetInfo.addEventListener((state) => { setOnline(state.isConnected !== false); if (state.isConnected) void syncNow(); });
    const app = AppState.addEventListener('change', (s) => { if (s === 'active') void syncNow(); });
    return () => { net(); app.remove(); };
  }, [syncNow]);

  // L'envoi se fait aussi depuis d'autres écrans (la caméra) : le compteur de cet écran doit suivre la file, sinon « 1 restante » reste affiché alors que tout est parti.
  useEffect(() => {
    const timer = setInterval(() => { void refresh(); }, 2000);
    return () => clearInterval(timer);
  }, [refresh]);

  return { pending, blocked, online, syncNow, refresh };
}
