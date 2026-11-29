import { storedPdfIsCurrent, storedPdfTime } from '../stored-pdf';

const t0 = Date.UTC(2026, 11, 1, 10, 0, 0);
const iso = (ms: number) => new Date(ms).toISOString();
const base = { pdfPath: `a1/c1/contrat-${t0}.pdf`, updatedAt: iso(t0 + 5_000), signedAt: iso(t0 - 60_000), clientSignedAt: iso(t0 - 90_000) };

describe('PDF du contrat déjà généré', () => {
  it('lit l\'heure de génération dans le nom du fichier', () => {
    expect(storedPdfTime(`a/b/contrat-${t0}.pdf`)).toBe(t0);
    expect(storedPdfTime('a/b/autre.pdf')).toBeNull();
    expect(storedPdfTime(null)).toBeNull();
  });
  it('à jour : on l\'affiche sans le régénérer (l\'envoi du chemin suit la génération de quelques secondes)', () => {
    expect(storedPdfIsCurrent(base)).toBe(true);
  });
  it('périmé : contrat modifié ou signé APRÈS la génération → on régénère', () => {
    expect(storedPdfIsCurrent({ ...base, updatedAt: iso(t0 + 10 * 60_000) })).toBe(false);
    expect(storedPdfIsCurrent({ ...base, clientSignedAt: iso(t0 + 10 * 60_000) })).toBe(false);
    expect(storedPdfIsCurrent({ ...base, signedAt: iso(t0 + 10 * 60_000) })).toBe(false);
  });
  it('pas de PDF ou nom illisible : on génère', () => {
    expect(storedPdfIsCurrent({ ...base, pdfPath: null })).toBe(false);
    expect(storedPdfIsCurrent({ ...base, pdfPath: 'a/b/x.pdf' })).toBe(false);
  });
});
