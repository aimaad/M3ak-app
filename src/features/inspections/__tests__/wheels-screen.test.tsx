/* eslint-disable import/first, @typescript-eslint/no-require-imports -- les « jest.mock » doivent précéder les imports et utilisent require */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import fr from '@/i18n/locales/fr.json';

const mockLookup = (key: string): string => key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], fr) as string;
const mockTranslate = (key: string, options?: Record<string, unknown>) => (mockLookup(key) ?? key).replace(/\{\{(\w+)\}\}/g, (_, name) => String(options?.[name] ?? ''));
const mockState = { policy: { inspectBody: true, inspectWheels: true, inspectInterior: true } as Record<string, boolean>, pending: 0, blocked: 0, online: true, photos: [] as unknown[], queued: [] as unknown[], captured: jest.fn(), takePhoto: jest.fn() };
const mockRouter = { replace: jest.fn(), back: jest.fn() };

jest.mock('@/i18n/use-language', () => ({ useLanguage: () => ({ language: 'fr', t: (key: string, o?: Record<string, unknown>) => mockTranslate(key, o) }) }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children, ...p }: { children: React.ReactNode }) => { const { View } = require('react-native'); return <View {...p}>{children}</View>; } }));
jest.mock('expo-router', () => ({ router: { replace: (...a: unknown[]) => mockRouter.replace(...a), back: (...a: unknown[]) => mockRouter.back(...a) } }));
jest.mock('@/features/rentals/departure-api', () => ({ getDeparturePolicy: async () => mockState.policy }));
jest.mock('../v2-api', () => ({ listPhotosV2: async () => mockState.photos }));
jest.mock('../evidence-queue-storage', () => ({ loadEvidenceQueue: async () => mockState.queued }));
jest.mock('../use-evidence-sync', () => ({ useEvidenceSync: () => ({ pending: mockState.pending, blocked: mockState.blocked, online: mockState.online, syncNow: async () => undefined, refresh: async () => undefined }) }));
jest.mock('../evidence-sync', () => ({ captureAndQueue: (...a: unknown[]) => mockState.captured(...a) }));

import type { CameraEngine, UseCameraEngine } from '../live-capture/engine';
import { WheelsScreen } from '../wheels-screen';

const { View } = require('react-native');
const simpleEngine: UseCameraEngine = () => ({
  live: false, available: true, hasPermission: true, requestPermission: async () => true, hasTorch: true, detecting: false, metrics: null,
  renderCamera: () => <View testID="camera" />,
  takePhoto: () => mockState.takePhoto(),
}) as CameraEngine;
const liveEngine = (sharpness: number): UseCameraEngine => {
  const metrics = { sharpness, brightness: 120, edgeDensity: 0, at: Date.now() };
  return ({ analyze }) => ({
    live: true, available: true, hasPermission: true, requestPermission: async () => true, hasTorch: true, detecting: false, metrics: analyze ? metrics : null,
    renderCamera: () => <View testID="camera" />,
    takePhoto: () => mockState.takePhoto(),
  }) as CameraEngine;
};
const renderScreen = async (engine: UseCameraEngine = simpleEngine, retake?: string) => render(<WheelsScreen inspectionId="insp1" agencyId="a1" type="depart" useEngine={engine} retake={retake} />);
const ph = (angle: string, validation = 'valide', rejectReason: string | null = null, seq = 1) => ({ id: `${angle}${seq}`, angle, kind: 'face', seq, validation, detectedFace: null, rejectReason });

describe('écran des roues', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockState.photos = [];
    mockState.queued = [];
    mockState.pending = 0;
    mockState.blocked = 0;
    mockState.online = true;
    mockState.policy = { inspectBody: true, inspectWheels: true, inspectInterior: true };
    mockState.takePhoto.mockResolvedValue({ uri: 'file:///r.jpg', width: 4000, height: 3000, orientation: 'up' });
    mockState.captured.mockResolvedValue({});
  });

  it('propose la première roue et le schéma des 4 roues', async () => {
    await renderScreen();
    expect(await screen.findByText('Roue avant droite')).toBeTruthy();
    expect(screen.getByLabelText('Roue arrière gauche : à prendre')).toBeTruthy();
    expect(screen.getByText(/Il manque : Roue avant droite, Roue avant gauche, Roue arrière droite, Roue arrière gauche/)).toBeTruthy();
  });
  it('prise de vue : roue visée, type « face », photo réduite à 1080 px, métadonnées', async () => {
    await renderScreen();
    await screen.findByText('Roue avant droite');
    await act(async () => { await fireEvent.press(screen.getByLabelText(fr.liveCapture.capture)); });
    const call = mockState.captured.mock.calls[0][0];
    expect(call).toMatchObject({ inspectionId: 'insp1', angle: 'jante_avant_droit', kind: 'face', pictureUri: 'file:///r.jpg' });
    expect(call.override).toEqual({ resize: { width: 1080 }, quality: 0.85 });
    expect(call.meta).toMatchObject({ angle: 'jante_avant_droit', forcedCapture: false, liveChecked: false });
  });
  it('ordre libre : toucher une roue sur le schéma la choisit', async () => {
    await renderScreen();
    await fireEvent.press(await screen.findByLabelText('Roue arrière gauche : à prendre'));
    expect((await screen.findAllByText('Roue arrière gauche')).length).toBeGreaterThan(0);
    await act(async () => { await fireEvent.press(screen.getByLabelText(fr.liveCapture.capture)); });
    expect(mockState.captured.mock.calls[0][0]).toMatchObject({ angle: 'jante_arriere_gauche' });
  });
  it('roues déjà prises : on passe à la suivante ; refus du serveur expliqué', async () => {
    mockState.photos = [ph('jante_avant_droit'), ph('jante_avant_gauche', 'refusee', 'too_dark')];
    await renderScreen();
    expect(await screen.findByText(/Photo refusée : Trop sombre/)).toBeTruthy();
    expect(screen.getByLabelText('Roue avant droite : prise')).toBeTruthy();
  });
  it('les 4 roues prises : écran de fin, puis intérieur', async () => {
    mockState.photos = ['jante_avant_droit', 'jante_avant_gauche', 'jante_arriere_droit', 'jante_arriere_gauche'].map((a) => ph(a));
    await renderScreen();
    expect(await screen.findByText(fr.inspectionWheels.allDone)).toBeTruthy();
    await fireEvent.press(screen.getByText(fr.inspectionWheels.next));
    expect(mockRouter.replace).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/inspection/interieur' }));
  });
  it('build natif : image floue = bouton verrouillé (aucune voiture exigée) ; image nette = bouton libre', async () => {
    await renderScreen(liveEngine(5));
    expect(await screen.findByText(fr.liveCapture.msg.blurry)).toBeTruthy();
    expect(screen.getByLabelText(fr.liveCapture.capture).props.accessibilityState.disabled).toBe(true);
  });
  it('build natif : image nette sans voiture dans le cadre = acceptée (une roue n\'est pas une voiture entière)', async () => {
    await renderScreen(liveEngine(500));
    expect(await screen.findByText(fr.liveCapture.msg.hold)).toBeTruthy();
    expect(screen.getByLabelText(fr.liveCapture.capture).props.accessibilityState.disabled).toBe(false);
  });

  describe('l\'envoi des photos ne bloque jamais l\'employé', () => {
    const all = () => ['jante_avant_droit', 'jante_avant_gauche', 'jante_arriere_droit', 'jante_arriere_gauche'].map((a) => ph(a));
    it('photos en cours d\'envoi : message, et on peut continuer tout de suite', async () => {
      mockState.photos = all();
      mockState.pending = 2;
      await renderScreen();
      expect(await screen.findByText(/Envoi des photos en arrière-plan \(2 restante\(s\)\) : vous pouvez continuer/)).toBeTruthy();
      await fireEvent.press(screen.getByText(fr.inspectionWheels.next));
      expect(mockRouter.replace).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/inspection/interieur' }));
    });
    it('tout est envoyé : on continue', async () => {
      mockState.photos = all();
      await renderScreen();
      expect(await screen.findByText(fr.liveCapture.send.done)).toBeTruthy();
      await fireEvent.press(screen.getByText(fr.inspectionWheels.next));
      expect(mockRouter.replace).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/inspection/interieur' }));
    });
    it('envoi bloqué : bouton « Réessayer », et on peut quand même continuer', async () => {
      mockState.photos = all();
      mockState.pending = 1;
      mockState.blocked = 1;
      await renderScreen();
      expect(await screen.findByText(fr.liveCapture.send.retry)).toBeTruthy();
      await fireEvent.press(screen.getByText(fr.inspectionWheels.next));
      expect(mockRouter.replace).toHaveBeenCalled();
    });
    it('sans réseau : on continue, les photos partiront au retour du réseau', async () => {
      mockState.photos = all();
      mockState.pending = 3;
      mockState.online = false;
      await renderScreen();
      expect(await screen.findByText(/Pas de connexion : 3 photo\(s\) partiront dès le retour du réseau/)).toBeTruthy();
      await fireEvent.press(screen.getByText(fr.inspectionWheels.next));
      expect(mockRouter.replace).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/inspection/interieur' }));
    });
  });

  it('intérieur désactivé par le propriétaire : après les roues, l\'écran « intérieur » s\'ouvre sans les photos', async () => {
    mockState.policy = { inspectBody: true, inspectWheels: true, inspectInterior: false };
    mockState.photos = ['jante_avant_droit', 'jante_avant_gauche', 'jante_arriere_droit', 'jante_arriere_gauche'].map((a) => ph(a));
    await renderScreen();
    await screen.findByText(fr.inspectionWheels.allDone);
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    await fireEvent.press(screen.getByText(fr.inspectionWheels.next));
    expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: '/inspection/interieur', params: expect.objectContaining({ photos: '0' }) });
  });

  it('refaire UNE roue depuis le bilan de fin : l\'écran s\'ouvre sur cette roue et revient au bilan juste après la prise', async () => {
    mockState.photos = ['jante_avant_droit', 'jante_avant_gauche', 'jante_arriere_droit'].map((a) => ph(a)).concat([ph('jante_arriere_gauche', 'refusee', 'too_dark')]);
    await renderScreen(simpleEngine, 'jante_arriere_gauche');
    expect((await screen.findAllByText('Roue arrière gauche')).length).toBeGreaterThan(0);
    await act(async () => { await fireEvent.press(screen.getByLabelText(fr.liveCapture.capture)); });
    expect(mockState.captured.mock.calls[0][0]).toMatchObject({ angle: 'jante_arriere_gauche', kind: 'face' });
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });
});
