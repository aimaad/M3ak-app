import { STACK_SCREEN_OPTIONS } from '../stack-options';

declare const __dirname: string;
declare function require(name: string): any;
const fs = require('node:fs');
const path = require('node:path');

const APP = path.resolve(__dirname, '../../app');
const LAYOUTS = ['_layout.tsx', 'equipe/_layout.tsx', '(tabs)/flotte/_layout.tsx', '(tabs)/accueil/_layout.tsx', '(tabs)/locations/_layout.tsx', '(tabs)/clients/_layout.tsx'];

describe('retour en arrière par glissement (iPhone)', () => {
  it('glisser depuis n\'importe où revient en arrière, sans en-tête natif', () => {
    expect(STACK_SCREEN_OPTIONS).toEqual({ headerShown: false, fullScreenGestureEnabled: true });
  });
  it('toutes les piles d\'écrans utilisent ces options (aucune ne redéfinit les siennes)', () => {
    for (const file of LAYOUTS) {
      const source: string = fs.readFileSync(path.join(APP, file), 'utf8');
      expect(source).toContain('<Stack screenOptions={STACK_SCREEN_OPTIONS} />');
      expect(source).not.toContain('screenOptions={{ headerShown: false }}');
    }
  });
  it('les écrans de signature et de création gardent le glissement DÉSACTIVÉ (un geste y ferait perdre le travail)', () => {
    for (const file of ['depart/[id]/signature.tsx', 'retour/[id]/retenue.tsx', 'profil/signature.tsx', '(tabs)/locations/[id]/cree.tsx']) {
      expect(fs.readFileSync(path.join(APP, file), 'utf8')).toContain('gestureEnabled: false');
    }
  });
});
