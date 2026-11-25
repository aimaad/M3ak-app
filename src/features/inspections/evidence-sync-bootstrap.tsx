import { useEvidenceSync } from './use-evidence-sync';

/** Reprend l'envoi des photos en attente dès l'ouverture de l'app (même après une fermeture), sans écran particulier. */
export function EvidenceSyncBootstrap() {
  useEvidenceSync(undefined);
  return null;
}
