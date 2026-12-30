/**
 * Écrans où la languette de langue n'est PAS affichée : les écrans d'accès (ils ont leur propre sélecteur), le démarrage,
 * et les écrans plein cadre (appareil photo, scanner, signature) où elle gênerait.
 */
const HIDDEN = [/^\/?$/, /^\/(login|signup|mot-de-passe-oublie|onboarding|configuration-agence)(\/|$)/, /scan(\/|$)/, /inspection/, /signature|signer/];

export function showLanguageHandle(pathname: string): boolean {
  return !HIDDEN.some((pattern) => pattern.test(pathname));
}
