/**
 * Un PDF déjà généré et enregistré peut être simplement AFFICHÉ (pas de régénération : plus rapide, et c'est le même document qu'à la première génération).
 * Il n'est refait que si le contrat a changé depuis (signature, départ…) : le nom du fichier porte l'heure de génération (`contrat-<ms>.pdf`),
 * on la compare aux dates du contrat. Sans heure lisible, on régénère par prudence.
 */
const TOLERANCE_MS = 2 * 60 * 1000; // l'enregistrement du chemin suit l'envoi de quelques secondes

export function storedPdfTime(pdfPath: string | null): number | null {
  const match = /contrat-(\d{10,})\.pdf$/.exec(pdfPath ?? '');
  return match ? Number(match[1]) : null;
}

export function storedPdfIsCurrent(contract: { pdfPath: string | null; updatedAt: string; signedAt?: string | null; clientSignedAt?: string | null }): boolean {
  const generatedAt = storedPdfTime(contract.pdfPath);
  if (generatedAt === null) return false;
  const changes = [contract.updatedAt, contract.signedAt, contract.clientSignedAt].map((iso) => (iso ? new Date(iso).getTime() : 0));
  return Math.max(...changes) <= generatedAt + TOLERANCE_MS;
}
