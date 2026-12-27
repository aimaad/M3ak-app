/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
// Parcours entre les onglets, avec les VRAIS fichiers de mise en page de l'application (onglets + piles) et des écrans factices :
// ce qui compte ici, c'est l'état de la navigation après « ouvrir un écran d'un autre onglet » puis « retour ».
declare const __dirname: string;
declare function require(name: string): any;
const fs = require('node:fs');
const path = require('node:path');

// La barrière « configuration de l'agence » n'est pas l'objet de ces tests : agence sans rôle, donc aucune redirection.
jest.mock('@/features/agency/hooks', () => ({ useMyAgency: () => ({ data: undefined }), useAgencyDetails: () => ({ data: undefined }) }));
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

import { finishWizard, leaveToLogin, safeBack } from '@/lib/navigation';
import { staleTabStacks, type TabBarState } from '@/lib/stale-tab-stacks';

const Page = (name: string) => function P() { return <Text>{name}</Text>; };
const real = (file: string) => require(`../${file}`).default;
const PAGES = ['inspection-interieur', 'inspection-carte', 'connexion', 'depart-documents', 'depart-signature', 'demarree', 'inspection-tour', 'fiche-client-nouveau', 'nv-voiture', 'scan', 'succes', 'calendrier', 'retour-etat', 'depart-etat', 'accueil', 'flotte', 'fiche-voiture', 'clients', 'fiche-client', 'locations', 'fiche-location', 'inspection-retour', 'inspection-analyse'];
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
  '(tabs)/flotte/nouveau/index': Page('nv-voiture'),
  '(tabs)/flotte/nouveau/scan': Page('scan'),
  '(tabs)/flotte/nouveau/succes': Page('succes'),
  '(tabs)/clients/nouveau/index': Page('fiche-client-nouveau'),
  '(tabs)/clients/nouveau/formulaire': Page('fiche-client-nouveau'),
  'depart/[id]/documents': Page('depart-documents'),
  'depart/[id]/signature': Page('depart-signature'),
  'depart/[id]/demarree': Page('demarree'),
  'inspection/tour': Page('inspection-tour'),
  login: Page('connexion'),
  'inspection/interieur': Page('inspection-interieur'),
  'inspection/carte': Page('inspection-carte'),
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

describe('le bug signalé : voiture « à inspecter » dans Flotte → Inspecter → retour', () => {
  it('après l\'inspection, « retour » ramène à la fiche de la voiture puis à la liste ; rouvrir Flotte ne montre PAS la page d\'inspection', async () => {
    await open('/flotte');
    await go(() => router.push('/flotte/v1'));
    // « Inspecter » = parcours de retour actuel (écran « état »), puis l'inspection elle-même.
    await go(() => router.push('/retour/r1/etat'));
    await go(() => router.push('/inspection/tour'));
    await go(() => router.replace('/inspection/interieur'));
    await go(() => router.replace('/inspection/carte'));
    // Fin de l'inspection : retour à l'écran « état » (une seule copie).
    await go(() => router.dismissTo('/retour/r1/etat'));
    expect(visible()).toEqual(['retour-etat']);
    await go(() => router.back());
    expect(visible()).toEqual(['fiche-voiture']);
    await go(() => router.back());
    expect(visible()).toEqual(['flotte']);
    // On change d'onglet puis on revient sur Flotte : la liste, pas une page d'inspection.
    await go(() => router.navigate('/clients'));
    await go(() => router.navigate('/flotte'));
    expect(visible()).toEqual(['flotte']);
  });
});

describe('déconnexion', () => {
  it('on arrive sur la connexion SANS aucun écran de la session précédente dans la pile (pas de retour possible vers les données de l\'autre personne)', async () => {
    await open('/locations/r1');
    await go(() => router.push('/depart/r1/documents'));
    await go(() => router.push('/inspection/tour'));
    await go(() => leaveToLogin());
    expect(visible()).toEqual(['connexion']);
    expect(router.canGoBack()).toBe(false);
  });
});

describe('bouton « retour » sur un écran ouvert directement (notification, lien) : jamais bloqué', () => {
  it('sans écran précédent, « retour » mène à l\'Accueil au lieu de ne rien faire', async () => {
    await open('/locations/r1');
    expect(visible()).toEqual(['fiche-location']);
    await go(() => safeBack());
    expect(visible()).toEqual(['accueil']);
  });
  it('avec un écran précédent, « retour » revient simplement en arrière', async () => {
    await open('/flotte');
    await go(() => router.push('/flotte/v1'));
    await go(() => safeBack());
    expect(visible()).toEqual(['flotte']);
  });
});

describe('fin d\'un assistant : plus aucun écran de l\'assistant ne reste dans la pile', () => {
  it('ajout d\'une voiture : « voir la flotte » → la liste, et « retour » ne rouvre PAS le début de l\'assistant', async () => {
    await open('/flotte');
    await go(() => router.push('/flotte/nouveau'));
    await go(() => router.push('/flotte/nouveau/scan'));
    await go(() => router.replace('/flotte/nouveau/succes'));
    await go(() => router.dismissTo('/flotte'));
    expect(visible()).toEqual(['flotte']);
    await go(() => router.navigate('/clients'));
    await go(() => router.back());
    expect(visible()).toEqual(['flotte']);
  });
  it('ajout d\'une voiture : « ouvrir la fiche » → la fiche, et « retour » ramène à la liste (pas à l\'assistant)', async () => {
    await open('/flotte');
    await go(() => router.push('/flotte/nouveau'));
    await go(() => router.replace('/flotte/nouveau/succes'));
    await go(() => finishWizard('/flotte', '/flotte/v1'));
    expect(visible()).toEqual(['fiche-voiture']);
    await go(() => router.back());
    expect(visible()).toEqual(['flotte']);
  });
  it('nouveau client : fiche du client créé, « retour » ramène à la liste des clients (pas au formulaire)', async () => {
    await open('/clients');
    await go(() => router.push('/clients/nouveau'));
    await go(() => router.push('/clients/nouveau/formulaire'));
    await go(() => finishWizard('/clients', '/clients/c1'));
    expect(visible()).toEqual(['fiche-client']);
    await go(() => router.back());
    expect(visible()).toEqual(['clients']);
  });
  it('inspection terminée : on revient à l\'écran « état » existant, sans en ajouter une 2e copie (un seul « retour » suffit)', async () => {
    await open('/locations/r1');
    await go(() => router.push('/depart/r1/documents'));
    await go(() => router.push('/inspection/tour'));
    await go(() => router.dismissTo('/depart/r1/documents'));
    expect(visible()).toEqual(['depart-documents']);
    await go(() => router.back());
    expect(visible()).toEqual(['fiche-location']);
  });
  it('départ terminé (« voir le dossier ») : la fiche de la location, sans pouvoir revenir dans le départ déjà fait', async () => {
    await open('/locations/r1');
    await go(() => router.push('/depart/r1/documents'));
    await go(() => router.push('/depart/r1/signature'));
    await go(() => router.replace('/depart/r1/demarree'));
    await go(() => router.dismissTo('/locations/r1'));
    expect(visible()).toEqual(['fiche-location']);
    await go(() => router.back());
    expect(visible()).toEqual(['fiche-location']);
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
  const sources = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry: { name: string; isDirectory(): boolean }) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? (entry.name === '__tests__' ? [] : sources(full)) : /\.tsx?$/.test(entry.name) ? [full] : [];
    });
  it('les fins d\'assistant et de parcours n\'utilisent plus « replace » vers une liste ou une fiche déjà dans la pile', () => {
    const root = path.resolve(__dirname, '../..');
    const offenders = sources(root)
      .flatMap((file: string) => fs.readFileSync(file, 'utf8').split('\n').map((line: string, i: number) => ({ file, line, n: i + 1 })))
      .filter(({ line }: { line: string }) => /router\.replace\((?:`\/locations\/\$\{id\}`|`\/clients\/\$\{customer\.id\}`|'\/flotte'\)|'\/flotte\/nouveau'\))/.test(line) && !/canGoBack/.test(line))
      .map(({ file, n }: { file: string; n: number }) => `${path.relative(root, file)}:${n}`);
    expect(offenders).toEqual([]);
  });
  const read = (file: string): string => fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8');
  it('les onglets reviennent à l\'écran d\'origine (history) et la vraie barre d\'onglets nettoie les piles orphelines', () => {
    expect(read('app/(tabs)/_layout.tsx')).toContain('backBehavior="history"');
    const bar = read('components/bottom-tab-bar.tsx');
    expect(bar).toContain('useResetStaleTabStacks(');
    expect(bar.indexOf('useResetStaleTabStacks(')).toBeLessThan(bar.indexOf('if (isDesktop || (isDetailScreen && !keepBar)) return null;'));
  });
});
