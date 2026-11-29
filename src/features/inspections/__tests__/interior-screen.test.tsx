/* eslint-disable import/first, @typescript-eslint/no-require-imports -- les « jest.mock » doivent précéder les imports et utilisent require */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import fr from '@/i18n/locales/fr.json';

const mockLookup = (key: string): string => key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], fr) as string;
const mockTranslate = (key: string, options?: Record<string, unknown>) => (mockLookup(key) ?? key).replace(/\{\{(\w+)\}\}/g, (_, name) => String(options?.[name] ?? ''));
const mockState = { queued: [] as unknown[], photos: [] as unknown[], saved: jest.fn(), analyse: jest.fn(), pending: 0, online: true };
const mockRouter = { replace: jest.fn(), back: jest.fn(), push: jest.fn() };

jest.mock('@/i18n/use-language', () => ({ useLanguage: () => ({ language: 'fr', t: (key: string, o?: Record<string, unknown>) => mockTranslate(key, o) }) }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children, ...p }: { children: React.ReactNode }) => { const { View } = require('react-native'); return <View {...p}>{children}</View>; } }));
jest.mock('expo-router', () => ({ router: { replace: (...a: unknown[]) => mockRouter.replace(...a), back: (...a: unknown[]) => mockRouter.back(...a), push: (...a: unknown[]) => mockRouter.push(...a) } }));
jest.mock('../v2-api', () => ({
  listPhotosV2: async () => mockState.photos,
  inspectionContext: async () => ({ rentalId: 'r1', vehicleId: 'v1' }),
  saveReadings: (...a: unknown[]) => mockState.saved(...a),
  analyseInspection: (...a: unknown[]) => mockState.analyse(...a),
  setManualMode: jest.fn(),
}));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  const value = (v: number) => ({ value: v });
  return { __esModule: true, default: { View, createAnimatedComponent: (c: unknown) => c }, useSharedValue: value, useAnimatedStyle: () => ({}), useReducedMotion: () => true, withTiming: (v: number) => v, withRepeat: (v: number) => v, withSequence: (v: number) => v, cancelAnimation: () => undefined, Easing: { inOut: () => undefined, quad: undefined } };
});
jest.mock('@/features/return/settings-hooks', () => ({ useInspectionEquipment: () => ({ data: [] }) }));
jest.mock('../evidence-queue-storage', () => ({ loadEvidenceQueue: async () => mockState.queued }));
jest.mock('@/features/rentals/departure-api', () => ({ getDeparturePolicy: async () => ({ inspectBody: true, inspectWheels: true, inspectInterior: true }) }));
jest.mock('../use-evidence-sync', () => ({ useEvidenceSync: () => ({ pending: mockState.pending, blocked: 0, online: mockState.online, syncNow: async () => undefined, refresh: async () => undefined }) }));
// La série de photos (écran sombre) est testée à part : ici on passe directement au formulaire.
jest.mock('../stations-screen', () => { const { Pressable, Text } = require('react-native'); return { StationsScreen: ({ onNext }: { onNext: () => void }) => <Pressable accessibilityRole="button" onPress={onNext}><Text>PHOTOS-FINIES</Text></Pressable>, SendNotice: () => null }; });

import { InteriorScreen } from '../interior-screen';

let client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
const wrap = (ui: React.ReactElement) => <QueryClientProvider client={client}>{ui}</QueryClientProvider>;
const engine = (() => ({})) as never;
const renderForm = async () => {
  await render(wrap(<InteriorScreen inspectionId="i1" agencyId="a1" type="depart" useEngine={engine} />));
  await fireEvent.press(await screen.findByText('PHOTOS-FINIES'));
};
const renderFormWithoutPhotos = async () => { await render(wrap(<InteriorScreen inspectionId="i1" agencyId="a1" type="depart" useEngine={engine} withPhotos={false} />)); };
/** Toutes les photos de l'inspection (carrosserie, roues, intérieur), toutes valides. `noReading` : le compteur n'a rien donné. */
const allPhotos = (noReading = false) => [
  ...['avant', 'avant_droit', 'lateral_droit', 'arriere_droit', 'arriere', 'arriere_gauche', 'lateral_gauche', 'avant_gauche'].map((a) => ({ id: a, angle: a, kind: 'face', seq: 1, validation: 'valide', detectedFace: a === 'lateral_droit' ? 'droite' : a === 'lateral_gauche' ? 'gauche' : a, rejectReason: null })),
  ...['jante_avant_droit', 'jante_avant_gauche', 'jante_arriere_droit', 'jante_arriere_gauche'].map((a) => ({ id: a, angle: a, kind: 'face', seq: 1, validation: 'valide', detectedFace: null, rejectReason: null })),
  ...['tableau_de_bord', 'siege_avant_gauche', 'banquette_arriere', 'coffre_interieur'].map((a) => ({ id: a, angle: a, kind: 'interior', seq: 1, validation: 'valide', detectedFace: null, rejectReason: null, readOdometer: a === 'tableau_de_bord' && !noReading ? 49470 : null, readFuel: a === 'tableau_de_bord' && !noReading ? 4 : null })),
];

const dash = (over: object = {}) => ({ id: 'd1', angle: 'tableau_de_bord', kind: 'interior', seq: 1, validation: 'valide', detectedFace: null, rejectReason: null, readOdometer: 49470, readFuel: 4, ...over });

describe('formulaire de l\'intérieur : kilométrage et carburant', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    mockState.photos = [];
    mockState.queued = [];
    mockState.pending = 0;
    mockState.online = true;
    mockState.saved.mockResolvedValue(undefined);
    mockState.analyse.mockResolvedValue({ ok: true });
  });

  it('préremplit le kilométrage et le carburant lus sur la photo du tableau de bord, modifiables', async () => {
    mockState.photos = [dash()];
    await renderForm();
    expect(await screen.findByText(/Lu sur la photo du tableau de bord : 49\s?470 km · carburant 4\/8/)).toBeTruthy();
    const km = screen.getByDisplayValue(/49\s?470/);
    await fireEvent.changeText(km, '50000');
    expect(screen.getByDisplayValue(/50\s?000/)).toBeTruthy();
  });

  it('BUG corrigé : effacer tout le kilométrage ne ramène PAS la valeur lue par l\'IA ; ce que l\'employé écrit la remplace', async () => {
    mockState.photos = allPhotos();
    await renderForm();
    const km = await screen.findByDisplayValue(/49\s?470/);
    await fireEvent.changeText(km, '');
    expect(screen.queryByDisplayValue(/49\s?470/)).toBeNull();
    expect(screen.queryByText(/Lu sur la photo du tableau de bord/)).toBeTruthy();
    await fireEvent.changeText(screen.getAllByDisplayValue('')[0], '50123');
    await act(async () => { await fireEvent.press(screen.getByText(fr.inspectionInterior.analyse)); });
    expect(mockState.saved).toHaveBeenCalledWith('i1', expect.objectContaining({ kilometrage: 50123 }));
  });
  it('kilométrage effacé puis enregistrement : le message apparaît (la valeur de l\'IA ne revient pas)', async () => {
    mockState.photos = allPhotos();
    await renderForm();
    await fireEvent.changeText(await screen.findByDisplayValue(/49\s?470/), '');
    await act(async () => { await fireEvent.press(screen.getByText(fr.inspectionInterior.analyse)); });
    expect(await screen.findByText(fr.inspectionInterior.kmRequired)).toBeTruthy();
    expect(mockState.saved).not.toHaveBeenCalled();
  });
  it('l\'IA n\'a rien lu : champs vides, à remplir à la main', async () => {
    mockState.photos = [dash({ readOdometer: null, readFuel: null })];
    await renderForm();
    await screen.findByText(fr.inspectionInterior.kilometrage);
    expect(screen.queryByText(/Lu sur la photo du tableau de bord/)).toBeNull();
  });

  it('BUG corrigé : une fois le kilométrage rempli, plus aucun message « renseignez le kilométrage », même après avoir quitté le champ', async () => {
    await renderForm();
    const field = await screen.findByLabelText(fr.inspectionInterior.kilometrage).catch(() => screen.getAllByDisplayValue('')[0]);
    await fireEvent(field, 'focus');
    await fireEvent.changeText(field, '12000');
    await fireEvent(field, 'blur');
    expect(screen.queryByText(fr.inspectionInterior.kmRequired)).toBeNull();
  });

  it('kilométrage vide : le message apparaît à l\'enregistrement, pas avant', async () => {
    mockState.photos = allPhotos(true);
    await renderForm();
    await screen.findByText(fr.inspectionInterior.kilometrage);
    expect(screen.queryByText(fr.inspectionInterior.kmRequired)).toBeNull();
    await act(async () => { await fireEvent.press(screen.getByText(fr.inspectionInterior.analyse)); });
    expect(await screen.findByText(fr.inspectionInterior.kmRequired)).toBeTruthy();
    expect(mockState.saved).not.toHaveBeenCalled();
  });

  it('enregistre le kilométrage prérempli (ou corrigé) et le carburant lu', async () => {
    mockState.photos = allPhotos();
    await renderForm();
    await screen.findByText(/Lu sur la photo/);
    await act(async () => { await fireEvent.press(screen.getByText(fr.inspectionInterior.analyse)); });
    expect(mockState.saved).toHaveBeenCalledWith('i1', expect.objectContaining({ kilometrage: 49470, fuelEighths: 4 }));
    expect(mockRouter.replace).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/inspection/carte' }));
  });

  it('propreté suggérée d\'après les photos (modifiable), enregistrée si l\'employé ne la change pas', async () => {
    mockState.photos = allPhotos().map((p) => (p.angle === 'siege_avant_gauche' ? { ...p, readCleanliness: 'sale' } : p.angle === 'avant' ? { ...p, readCleanliness: 'propre' } : p));
    await renderForm();
    expect(await screen.findByText(fr.inspectionInterior.suggestedHint)).toBeTruthy();
    await act(async () => { await fireEvent.press(screen.getByText(fr.inspectionInterior.analyse)); });
    expect(mockState.saved).toHaveBeenCalledWith('i1', expect.objectContaining({ cleanlinessInterior: 'sale', cleanlinessExterior: 'propre' }));
  });

  it('intérieur désactivé : pas de photos, seulement kilométrage et carburant ; équipements et fumée ne sont pas affirmés', async () => {
    mockState.photos = allPhotos(true).filter((p) => p.kind === 'face');
    await renderFormWithoutPhotos();
    expect(await screen.findByText(fr.inspectionInterior.kilometrage)).toBeTruthy();
    expect(screen.queryByText('PHOTOS-FINIES')).toBeNull();
    expect(screen.queryByText(fr.inspectionInterior.equipment)).toBeNull();
    expect(screen.queryByText(fr.inspectionInterior.smokeNote)).toBeNull();
    await fireEvent.changeText(screen.getAllByDisplayValue('')[0], '12000');
    await act(async () => { await fireEvent.press(screen.getByText(fr.inspectionInterior.analyse)); });
    expect(mockState.saved).toHaveBeenCalledWith('i1', expect.objectContaining({ kilometrage: 12000, equipment: null, smokeOdor: null, cleanlinessInterior: null }));
  });

  describe('bilan de fin : photos à refaire, analyse après l\'envoi', () => {
    it('une roue refusée est déclarée avec la raison et un bouton « Refaire » qui ouvre directement la prise de vue de CETTE roue', async () => {
      mockState.photos = allPhotos().map((p) => (p.angle === 'jante_avant_droit' ? { ...p, validation: 'refusee', rejectReason: 'too_dark' } : p));
      await renderForm();
      expect(await screen.findByText(/1 photo\(s\) à refaire avant l'analyse/)).toBeTruthy();
      expect(screen.getByText(/Roue avant droite · refusée : Trop sombre/)).toBeTruthy();
      await fireEvent.press(screen.getByText(fr.inspectionInterior.review.redo));
      expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/inspection/roues', params: expect.objectContaining({ inspectionId: 'i1', retake: 'jante_avant_droit', vehicleId: 'v1', rentalId: 'r1' }) });
    });
    it('photo à refaire : l\'analyse normale est verrouillée, mais on peut analyser sans ces photos (l\'employé décide)', async () => {
      mockState.photos = allPhotos().map((p) => (p.angle === 'coffre_interieur' ? { ...p, validation: 'refusee', rejectReason: 'blurry' } : p));
      await renderForm();
      await screen.findByText(/à refaire avant l'analyse/);
      await act(async () => { await fireEvent.press(screen.getByText(fr.inspectionInterior.review.analyseWithout)); });
      expect(mockState.analyse).toHaveBeenCalledTimes(1);
    });
    it('tout est bon : aucun bilan d\'erreurs, analyse immédiate', async () => {
      mockState.photos = allPhotos();
      await renderForm();
      await screen.findByText(/Lu sur la photo du tableau de bord/);
      expect(screen.queryByText(/à refaire avant l'analyse/)).toBeNull();
      await act(async () => { await fireEvent.press(screen.getByText(fr.inspectionInterior.analyse)); });
      expect(mockState.analyse).toHaveBeenCalledTimes(1);
    });
    it('envoi encore en cours : l\'analyse attend, puis démarre toute seule dès que tout est envoyé', async () => {
      mockState.photos = allPhotos();
      mockState.pending = 2;
      await renderForm();
      await screen.findByText(/Lu sur la photo du tableau de bord/);
      await act(async () => { await fireEvent.press(screen.getByText(fr.inspectionInterior.review.analyseWhenReady)); });
      expect(mockState.analyse).not.toHaveBeenCalled();
      expect(await screen.findByText(/L'analyse démarrera dès que toutes les photos seront envoyées \(2 restante\(s\)\)/)).toBeTruthy();
      mockState.pending = 0;
      await act(async () => { await screen.rerender(wrap(<InteriorScreen inspectionId="i1" agencyId="a1" type="depart" useEngine={engine} />)); });
      await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
      expect(mockState.analyse).toHaveBeenCalledTimes(1);
    });
    it('analyse en cours : barre de progression avec pourcentage et étape, jamais bloquée à 0', async () => {
      mockState.photos = allPhotos();
      let finish: (v: { ok: boolean }) => void = () => undefined;
      mockState.analyse.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
      await renderForm();
      await screen.findByText(/Lu sur la photo du tableau de bord/);
      await act(async () => { await fireEvent.press(screen.getByText(fr.inspectionInterior.analyse)); });
      expect(await screen.findByText(/Analyse en cours : \d+ %/)).toBeTruthy();
      expect(screen.getByRole('progressbar')).toBeTruthy();
      expect(screen.getByText(/Analyse des photos par l'IA…|Enregistrement des relevés…/)).toBeTruthy();
      expect(screen.getByText(fr.inspectionInterior.progress.estimate)).toBeTruthy();
      expect(screen.queryByText(fr.inspectionInterior.analyse)).toBeNull();
      await act(async () => { finish({ ok: true }); });
      expect(mockRouter.replace).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/inspection/carte' }));
    });
    it('envoi en cours et kilométrage manquant : pas d\'analyse en attente, le message apparaît', async () => {
      mockState.photos = allPhotos(true);
      mockState.pending = 1;
      await renderForm();
      await screen.findByText(fr.inspectionInterior.kilometrage);
      await act(async () => { await fireEvent.press(screen.getByText(fr.inspectionInterior.review.analyseWhenReady)); });
      expect(await screen.findByText(fr.inspectionInterior.kmRequired)).toBeTruthy();
      expect(screen.queryByText(/L'analyse démarrera dès que/)).toBeNull();
    });
    it('photos coincées dans l\'envoi : bouton « Réessayer »', async () => {
      mockState.photos = allPhotos();
      mockState.queued = [{ inspectionId: 'i1', angle: 'avant', kind: 'face', seq: 2, blocked: true }];
      await renderForm();
      expect(await screen.findByText(fr.liveCapture.send.retry)).toBeTruthy();
    });
  });
});
