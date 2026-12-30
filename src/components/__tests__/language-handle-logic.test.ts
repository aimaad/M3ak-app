import { showLanguageHandle } from '../language-handle-logic';

describe('languette de langue : où elle s\'affiche', () => {
  it.each(['/accueil', '/clients', '/flotte/abc', '/locations/12/retour', '/profil', '/chat/5', '/entreprise', '/notifications'])('visible sur %s', (path) => {
    expect(showLanguageHandle(path)).toBe(true);
  });

  it.each(['/', '/login', '/signup', '/mot-de-passe-oublie', '/onboarding', '/configuration-agence', '/clients/nouveau/scan', '/flotte/nouveau/scan', '/inspection/tour', '/locations/1/inspection-depart', '/profil/signature', '/contrats/3/signer', '/depart/2/signature'])('masquée sur %s', (path) => {
    expect(showLanguageHandle(path)).toBe(false);
  });
});
