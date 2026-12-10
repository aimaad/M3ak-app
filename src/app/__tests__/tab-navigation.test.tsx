/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
// Parcours entre les onglets, avec les VRAIS fichiers de mise en page de l'application (onglets + piles) et des écrans factices :
// ce qui compte ici, c'est l'état de la navigation après « ouvrir un écran d'un autre onglet » puis « retour ».
declare const __dirname: string;
declare function require(name: string): any;
const fs = require('node:fs');
const path = require('node:path');

jest.mock('@/components/bottom-tab-bar', () => ({
  // Même branchement que la vraie barre d'onglets : le nettoyage des piles orphelines.
  AppTabBar: ({ state, descriptors }: { state: never; descriptors: never }) => {
    require('@/lib/stale-tab-stacks').useResetStaleTabStacks(state, descriptors);
    return null;
  },
}));

import { router } from 'expo-router';
import { act, renderRouter, screen } from 'expo-router/testing-library';
import { Text } from 'react-native';

import { staleTabStacks, type TabBarState } from '@/lib/stale-tab-stacks';

const Page = (name: string) => function P() { return <Text>{name}</Text>; };
const real = (file: string) => require(`../${file}`).default;
const PAGES = ['calendrier', 'retour-etat', 'depart-etat', 'accueil', 'flotte', 'fiche-voiture', 'clients', 'fiche-client', 'locations', 'fiche-location', 'inspection-retour', 'inspection-analyse'];
const visible = () => PAGES.filter((name) => screen.queryByText(name));

const files = () => ({
  _layout: Page('racine'),
  '(tabs)/_layout': real('(tabs)/_layout'),
  '(tabs)/accueil/_layout': real('(tabs)/accueil/_layout'),
  '(tabs)/accueil/index': Page('accueil'),
  '(tabs)/flotte/_layout': real('(tabs)/flotte/_layout'),
  '(tabs)/flotte/index': Page('flotte'),
  '(tabs)/flotte/[id]/index': Page('fiche-voiture'),
  '(tabs)/clients/_layout': real('(tabs)/clients/_layout'),
  '(tabs)/clients/index': Page('clients'),
  '(tabs)/clients/[id]/index': Page('fiche-client'),
  '(tabs)/locations/_layout': real('(tabs)/locations/_layout'),
  '(tabs)/locations/index': Page('locations'),
  '(tabs)/locations/calendrier': Page('calendrier'),
  '(tabs)/locations/[id]/index': Page('fiche-location'),
  '(tabs)/locations/[id]/inspection-retour': real('(tabs)/locations/[id]/inspection-retour'),
  '(tabs)/locations/[id]/depart': real('(tabs)/locations/[id]/depart'),
  '(tabs)/locations/[id]/retour': real('(tabs)/locations/[id]/retour'),
  '(tabs)/locations/[id]/inspection-depart': real('(tabs)/locations/[id]/inspection-depart'),
  'depart/[id]/etat': Page('depart-etat'),
  'retour/[id]/etat': Page('retour-etat'),
  '(tabs)/locations/[id]/inspection-analyse': Page('inspection-analyse'),
});

async function open(initialUrl: string) {
  const files_ = files();
  // Racine de test : la même pile que l'application (options communes), sans les fournisseurs (session, requêtes…).
  files_._layout = function Root() {
    const { Stack } = require('expo-router');
    const { STACK_SCREEN_OPTIONS } = require('@/lib/stack-options');
    return <Stack screenOptions={STACK_SCREEN_OPTIONS} />;
  };
  await renderRouter(files_ as never, { initialUrl });
}
const go = async (action: () => void) => { await act(async () => { action(); }); };

describe('retour après l\'ouverture d\'un écran d\'un AUTRE onglet', () => {
  it('Flotte → fiche voiture → inspection (onglet Locations) → retour : on retrouve la fiche voiture, pas l\'Accueil', async () => {
    await open('/flotte');
    await go(() => router.push('/flotte/v1'));
    await go(() => router.push('/locations/r1/inspection-analyse'));
    expect(visible()).toEqual(['inspection-analyse']);
    await go(() => router.back());
    expect(visible()).toEqual(['fiche-voiture']);
    await go(() => router.back());
    expect(visible()).toEqual(['flotte']);
  });

  it('l\'onglet Locations est nettoyé quand on le quitte : on y retrouve sa LISTE, jamais la page d\'inspection oubliée', async () => {
    await open('/flotte');
    await go(() => router.push('/locations/r1/inspection-analyse'));
    await go(() => router.back());
    expect(visible()).toEqual(['flotte']);
    await go(() => router.navigate('/locations'));
    expect(visible()).toEqual(['locations']);
    await go(() => router.back());
    expect(visible()).toEqual(['flotte']);
  });

  it('même chose depuis Clients : fiche client → location → retour → fiche client', async () => {
    await open('/clients');
    await go(() => router.push('/clients/c1'));
    await go(() => router.push('/locations/r1'));
    expect(visible()).toEqual(['fiche-location']);
    await go(() => router.back());
    expect(visible()).toEqual(['fiche-client']);
  });

  it('dans un même onglet rien ne change : fiche → retour → liste', async () => {
    await open('/flotte');
    await go(() => router.push('/flotte/v1'));
    await go(() => router.back());
    expect(visible()).toEqual(['flotte']);
  });

  it('on n\'empile pas la liste sur elle-même en revenant sur un onglet', async () => {
    await open('/flotte');
    await go(() => router.navigate('/clients'));
    await go(() => router.navigate('/flotte'));
    await go(() => router.back());
    expect(visible()).toEqual(['clients']);
  });
});

describe('liens vers la liste d\'un onglet depuis un écran du même onglet', () => {
  it('Locations → calendrier → « voir la liste » : on revient à la liste existante, sans l\'empiler une 2e fois', async () => {
    await open('/locations');
    await go(() => router.push('/locations/calendrier'));
    expect(visible()).toEqual(['calendrier']);
    await go(() => router.dismissTo('/locations'));
    expect(visible()).toEqual(['locations']);
    await go(() => router.navigate('/flotte'));
    await go(() => router.back());
    expect(visible()).toEqual(['locations']);
  });
});

describe('anciens écrans d\'inspection, de départ et de retour : jamais ouverts, on arrive dans le parcours actuel', () => {
  it('ancienne inspection de retour (depuis Flotte) → parcours de retour, étape « état »', async () => {
    await open('/flotte');
    await go(() => router.push('/locations/r1/inspection-retour'));
    expect(visible()).toEqual(['retour-etat']);
  });
  it('ancienne inspection de départ → parcours de départ, étape « état »', async () => {
    await open('/flotte');
    await go(() => router.push('/locations/r1/inspection-depart'));
    expect(visible()).toEqual(['depart-etat']);
  });
  it('ancien départ / ancien retour → la fiche de la location, qui propose la bonne étape', async () => {
    await open('/flotte');
    await go(() => router.push('/locations/r1/depart'));
    expect(visible()).toEqual(['fiche-location']);
    await go(() => router.push('/locations/r1/retour'));
    expect(visible()).toEqual(['fiche-location']);
  });
});

describe('piles orphelines des onglets (logique pure)', () => {
  const stack = (names: string[]) => ({ key: 'nav', index: names.length - 1, routes: names.map((name) => ({ key: `${name}-k`, name })) });
  const state = (focused: number, stacks: (string[] | undefined)[]): TabBarState => ({ index: focused, routes: stacks.map((names, i) => ({ key: `tab${i}`, name: `tab${i}`, state: names ? { ...stack(names), key: `nav${i}` } : undefined })) });

  it('un onglet quitté dont la pile ne commence pas par la liste est orphelin', () => {
    expect(staleTabStacks(state(0, [['index'], ['[id]/inspection-retour'], ['index', '[id]/index']])).map((s) => s.tabKey)).toEqual(['tab1']);
  });
  it('l\'onglet affiché n\'est jamais touché, ni un onglet jamais ouvert', () => {
    expect(staleTabStacks(state(1, [['index'], ['[id]/inspection-retour'], undefined]))).toEqual([]);
  });
});

describe('branchements dans l\'application', () => {
  const read = (file: string): string => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8');
  it('les onglets reviennent à l\'écran d\'origine (history) et la vraie barre d\'onglets nettoie les piles orphelines', () => {
    expect(read('app/(tabs)/_layout.tsx')).toContain('backBehavior="history"');
    const bar = read('components/bottom-tab-bar.tsx');
    expect(bar).toContain('useResetStaleTabStacks(');
    expect(bar.indexOf('useResetStaleTabStacks(')).toBeLessThan(bar.indexOf('if (isDesktop || isDetailScreen) return null;'));
  });
});
