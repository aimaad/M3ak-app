/* eslint-disable import/first, @typescript-eslint/no-require-imports -- les « jest.mock » doivent précéder les imports et utilisent require */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import fr from '@/i18n/locales/fr.json';

const mockLookup = (key: string): string => key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], fr) as string;
const mockTranslate = (key: string, options?: Record<string, unknown>) => (mockLookup(key) ?? key).replace(/\{\{(\w+)\}\}/g, (_, name) => String(options?.[name] ?? ''));

const mockState = { pending: 0, blocked: 0, online: true, confirmPlate: jest.fn(), policy: jest.fn(), location: jest.fn(), diagnose: jest.fn(), refs: {} as Record<string, string>, photos: [] as unknown[], queued: [] as unknown[], captured: jest.fn(), takePhoto: jest.fn() };
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };

jest.mock('@/i18n/use-language', () => ({ useLanguage: () => ({ language: 'fr', t: (key: string, o?: Record<string, unknown>) => mockTranslate(key, o) }) }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children, ...p }: { children: React.ReactNode }) => { const { View } = require('react-native'); return <View {...p}>{children}</View>; } }));
jest.mock('expo-router', () => ({ router: { replace: (...a: unknown[]) => mockRouter.replace(...a), back: (...a: unknown[]) => mockRouter.back(...a) } }));
jest.mock('@/features/rentals/departure-api', () => ({ getDeparturePolicy: (...a: unknown[]) => mockState.policy(...a) }));
jest.mock('expo-location', () => ({ requestForegroundPermissionsAsync: (...a: unknown[]) => mockState.location(...a), getCurrentPositionAsync: jest.fn(), Accuracy: { Balanced: 3 } }));
jest.mock('react-native-svg', () => { const { View } = require('react-native'); const C = ({ children }: { children?: React.ReactNode }) => <View>{children}</View>; return { __esModule: true, default: C, G: C, Path: C }; });
jest.mock('../v2-api', () => ({ getVehiclePlate: async () => '8921 | ب | 14', confirmPlateOverride: (...a: unknown[]) => mockState.confirmPlate(...a), startInspectionV2: async () => ({ id: 'insp1', manual: false, plateOverride: false }), listPhotosV2: async () => mockState.photos, setManualMode: jest.fn() }));
jest.mock('../evidence-queue-storage', () => ({ loadEvidenceQueue: async () => mockState.queued }));
jest.mock('../use-evidence-sync', () => ({ useEvidenceSync: () => ({ pending: mockState.pending, blocked: mockState.blocked, online: mockState.online, syncNow: async () => undefined, refresh: async () => undefined }) }));
jest.mock('../live-capture/reference-api', () => ({ fetchDepartureReferences: async () => mockState.refs }));
jest.mock('../evidence', () => ({ diagnoseAi: (...a: unknown[]) => mockState.diagnose(...a) }));
jest.mock('../evidence-sync', () => ({ captureAndQueue: (...a: unknown[]) => mockState.captured(...a) }));

import type { CameraEngine, UseCameraEngine } from '../live-capture/engine';
import { LiveCaptureScreen } from '../live-capture-screen';

const { View } = require('react-native');
const simpleEngine: UseCameraEngine = () => ({
  live: false, available: true, hasPermission: true, requestPermission: async () => true, hasTorch: true, detecting: false, metrics: null,
  renderCamera: () => <View testID="camera" />,
  takePhoto: () => mockState.takePhoto(),
}) as CameraEngine;

/** Moteur « natif » simulé : analyse en direct + voiture détectée. Les mesures sont créées UNE fois (comme l'état d'un vrai moteur). */
const liveEngine = (carBox: { x: number; y: number; w: number; h: number } | null): UseCameraEngine => {
  const metrics = { sharpness: 500, brightness: 120, edgeDensity: 0.3, carBox, at: Date.now() };
  // Comme un vrai moteur : aucune mesure tant que la caméra n'est pas à l'écran (`analyze`).
  return ({ analyze }) => ({
    live: true, available: true, hasPermission: true, requestPermission: async () => true, hasTorch: true, detecting: true, metrics: analyze ? metrics : null,
    renderCamera: () => <View testID="camera" />,
    takePhoto: () => mockState.takePhoto(),
  }) as CameraEngine;
};

const renderScreen = async (engine: UseCameraEngine = simpleEngine, type: 'depart' | 'retour' = 'depart', retake?: 'avant_droit') => render(<LiveCaptureScreen agencyId="a1" vehicleId="v1" rentalId="r1" type={type} useEngine={engine} retake={retake} />);
/** Passe du « tour libre » (par défaut) au mode guidé : silhouette et ordre imposés. */
const goGuided = async () => { await fireEvent.press(await screen.findByLabelText(fr.liveCapture.free.modeGuided)); await screen.findByLabelText(fr.liveCapture.free.modeFree); };

describe('écran de prise de photos (caméra simplifiée, sans analyse en direct)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockState.photos = [];
    mockState.queued = [];
    mockState.refs = {};
    mockState.pending = 0;
    mockState.blocked = 0;
    mockState.online = true;
    mockState.diagnose.mockReset();
    mockState.confirmPlate.mockReset();
    mockState.confirmPlate.mockResolvedValue(undefined);
    mockState.policy.mockResolvedValue({ captureGps: true, inspectBody: true, inspectWheels: true, inspectInterior: true });
    mockState.location.mockResolvedValue({ granted: false });
    mockState.takePhoto.mockResolvedValue({ uri: 'file:///p.jpg', width: 4000, height: 3000, orientation: 'right' });
    mockState.captured.mockResolvedValue({});
  });

  it('affiche l\'étape 1 sur 8, la consigne simplifiée, et un bouton libre', async () => {
    await renderScreen();
    await goGuided();
    expect(await screen.findByText('Photographiez : Avant')).toBeTruthy();
    expect(screen.getByText('Étape 1 sur 8')).toBeTruthy();
    expect(screen.getByText(fr.liveCapture.msg.simple)).toBeTruthy();
    expect(screen.queryByText(fr.liveCapture.force)).toBeNull();
    expect(screen.getByLabelText(fr.liveCapture.capture).props.accessibilityState.disabled).toBe(false);
  });

  it('prise de vue : photo réduite à 1080 px (orientation prise en compte), JPEG 85 %, métadonnées sans analyse en direct', async () => {
    await renderScreen();
    await screen.findByText(fr.liveCapture.free.hint);
    await act(async () => { await fireEvent.press(screen.getByLabelText(fr.liveCapture.capture)); });
    expect(mockState.captured).toHaveBeenCalledTimes(1);
    const call = mockState.captured.mock.calls[0][0];
    expect(call).toMatchObject({ inspectionId: 'insp1', angle: 'avant', kind: 'face', pictureUri: 'file:///p.jpg' });
    // 4000×3000 pivotée = 3000×4000 affichée : le grand côté (hauteur) passe à 1080.
    expect(call.override).toEqual({ resize: { height: 1080 }, quality: 0.85 });
    expect(call.meta).toMatchObject({ angle: 'avant', forcedCapture: false, liveChecked: false });
  });

  it('un angle refusé par le serveur redevient l\'angle courant avec la raison', async () => {
    mockState.photos = [{ id: 'p1', angle: 'avant', kind: 'face', seq: 1, validation: 'valide', detectedFace: 'avant', rejectReason: null }, { id: 'p2', angle: 'avant_droit', kind: 'face', seq: 1, validation: 'refusee', detectedFace: null, rejectReason: 'blurry' }];
    await renderScreen();
    await goGuided();
    expect(await screen.findByText('Photographiez : Avant-droit (3/4)')).toBeTruthy();
    expect(screen.getByText(/Photo refusée : Photo floue/)).toBeTruthy();
  });

  describe('est-ce la bonne voiture ? (plaque)', () => {
    const withPlate = (plateCheck: string, plateRead = '1234 | د | 6') => [{ id: 'p1', angle: 'avant', kind: 'face', seq: 1, validation: 'valide', detectedFace: 'avant', rejectReason: null, plateCheck, plateRead }];
    it('plaque différente : alerte avec la plaque lue et la plaque attendue', async () => {
      mockState.photos = withPlate('mismatch');
      await renderScreen();
      expect(await screen.findByText(/la plaque lue \(1234 .+ 6\) ne correspond pas à la voiture de cette location \(8921 .+ 14\)/)).toBeTruthy();
      expect(screen.getByText(fr.liveCapture.plate.confirmButton)).toBeTruthy();
    });
    it('l\'employé confirme que c\'est la bonne voiture : enregistré côté serveur, alerte remplacée par un rappel', async () => {
      mockState.photos = withPlate('mismatch');
      await renderScreen();
      await fireEvent.press(await screen.findByText(fr.liveCapture.plate.confirmButton));
      expect(mockState.confirmPlate).toHaveBeenCalledWith('insp1');
      expect(await screen.findByText(/Vous avez confirmé que c'est la bonne voiture/)).toBeTruthy();
      expect(screen.queryByText(fr.liveCapture.plate.confirmButton)).toBeNull();
    });
    it('confirmation impossible (réseau) : message, l\'alerte reste', async () => {
      mockState.photos = withPlate('mismatch');
      mockState.confirmPlate.mockRejectedValue(new Error('réseau'));
      await renderScreen();
      await fireEvent.press(await screen.findByText(fr.liveCapture.plate.confirmButton));
      expect(await screen.findByText(fr.liveCapture.plate.confirmError)).toBeTruthy();
      expect(screen.getByText(fr.liveCapture.plate.confirmButton)).toBeTruthy();
    });
    it('plaque conforme : pastille verte ; un chiffre de différence : simple conseil', async () => {
      mockState.photos = withPlate('match', '8921 | ب | 14');
      await renderScreen();
      expect(await screen.findByText(/Plaque vérifiée : c'est la bonne voiture \(8921/)).toBeTruthy();
      expect(screen.queryByText(fr.liveCapture.plate.confirmButton)).toBeNull();
    });
    it('plaque différente non confirmée : on ne peut pas passer à la suite depuis l\'écran de fin', async () => {
      mockState.photos = ['avant', 'avant_droit', 'lateral_droit', 'arriere_droit', 'arriere', 'arriere_gauche', 'lateral_gauche', 'avant_gauche'].map((angle, i) => ({ id: `p${i}`, angle, kind: 'face', seq: 1, validation: 'valide', detectedFace: angle === 'lateral_droit' ? 'droite' : angle === 'lateral_gauche' ? 'gauche' : angle, rejectReason: null, plateCheck: i === 7 ? 'mismatch' : null, plateRead: '1234 | د | 6' }));
      await renderScreen();
      await screen.findByText(fr.liveCapture.zoom.add);
      await fireEvent.press(screen.getByText(fr.liveCapture.zoom.skip));
      expect(mockRouter.replace).not.toHaveBeenCalled();
      await fireEvent.press(screen.getByText(fr.liveCapture.plate.confirmButton));
      await fireEvent.press(await screen.findByText(fr.liveCapture.zoom.skip));
      expect(mockRouter.replace).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/inspection/roues' }));
    });
  });

  describe('parties de l\'inspection choisies par le propriétaire', () => {
    const policy = (over: object) => ({ captureGps: false, inspectBody: true, inspectWheels: true, inspectInterior: true, ...over });
    it('carrosserie désactivée : l\'inspection est créée puis on passe directement aux roues', async () => {
      mockState.policy.mockResolvedValue(policy({ inspectBody: false }));
      await renderScreen();
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: '/inspection/roues', params: expect.objectContaining({ inspectionId: 'insp1', photos: '1' }) });
    });
    it('carrosserie et roues désactivées : directement à l\'intérieur', async () => {
      mockState.policy.mockResolvedValue(policy({ inspectBody: false, inspectWheels: false }));
      await renderScreen();
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: '/inspection/interieur', params: expect.objectContaining({ photos: '1' }) });
    });
    it('carrosserie active, roues désactivées : à la fin du tour, on passe à l\'intérieur ; intérieur désactivé : sans les photos', async () => {
      mockState.policy.mockResolvedValue(policy({ inspectWheels: false, inspectInterior: false }));
      mockState.photos = ['avant', 'avant_droit', 'lateral_droit', 'arriere_droit', 'arriere', 'arriere_gauche', 'lateral_gauche', 'avant_gauche'].map((angle, i) => ({ id: `p${i}`, angle, kind: 'face', seq: 1, validation: 'valide', detectedFace: angle === 'lateral_droit' ? 'droite' : angle === 'lateral_gauche' ? 'gauche' : angle, rejectReason: null }));
      await renderScreen();
      await fireEvent.press(await screen.findByText(fr.liveCapture.zoom.skip));
      expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: '/inspection/interieur', params: expect.objectContaining({ photos: '0' }) });
    });
  });

  it('refaire UNE photo depuis le bilan de fin : s\'ouvre sur ce côté, sans redemander la position, et revient au bilan après la prise', async () => {
    mockState.photos = [{ id: 'p1', angle: 'avant', kind: 'face', seq: 1, validation: 'valide', detectedFace: 'avant', rejectReason: null }, { id: 'p2', angle: 'avant_droit', kind: 'face', seq: 1, validation: 'refusee', detectedFace: null, rejectReason: 'blurry' }];
    await renderScreen(simpleEngine, 'depart', 'avant_droit');
    expect(await screen.findByText('Photographiez : Avant-droit (3/4)')).toBeTruthy();
    expect(mockState.location).not.toHaveBeenCalled();
    await act(async () => { await fireEvent.press(screen.getByLabelText(fr.liveCapture.capture)); });
    expect(mockState.captured.mock.calls[0][0]).toMatchObject({ angle: 'avant_droit', kind: 'face' });
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  describe('position GPS réglable par le propriétaire', () => {
    it('autorisée : la localisation est demandée au début de l\'inspection', async () => {
      await renderScreen();
      await screen.findByText(fr.liveCapture.free.hint);
      expect(mockState.location).toHaveBeenCalledTimes(1);
    });
    it('désactivée par le propriétaire : l\'autorisation n\'est jamais demandée', async () => {
      mockState.policy.mockResolvedValue({ captureGps: false, inspectBody: true, inspectWheels: true, inspectInterior: true });
      await renderScreen();
      await screen.findByText(fr.liveCapture.free.hint);
      expect(mockState.location).not.toHaveBeenCalled();
    });
    it('réglage illisible (réseau) : on ne demande pas, et l\'inspection démarre quand même', async () => {
      mockState.policy.mockRejectedValue(new Error('réseau'));
      await renderScreen();
      await screen.findByText(fr.liveCapture.free.hint);
      expect(mockState.location).not.toHaveBeenCalled();
    });
  });

  it('tour libre par défaut : consigne, schéma de couverture et liste de ce qui manque', async () => {
    mockState.photos = [{ id: 'p1', angle: 'avant', kind: 'face', seq: 1, validation: 'valide', detectedFace: 'arriere', rejectReason: null }];
    await renderScreen();
    expect(await screen.findByText(fr.liveCapture.free.hint)).toBeTruthy();
    // c'est la face reconnue (l'arrière) qui compte, pas le côté visé par l'app
    expect(screen.getByLabelText('Arrière : pris')).toBeTruthy();
    expect(screen.getByLabelText('Avant : à prendre')).toBeTruthy();
    expect(screen.getByText(/Il manque : Avant, Avant-droit/)).toBeTruthy();
    expect(screen.queryByText(/Arrière,/)).toBeNull();
  });
  it('tour libre : toucher une pastille reprend ce côté en mode guidé', async () => {
    mockState.photos = [{ id: 'p1', angle: 'avant', kind: 'face', seq: 1, validation: 'valide', detectedFace: 'avant', rejectReason: null }];
    await renderScreen();
    await fireEvent.press(await screen.findByLabelText('Avant : pris'));
    expect(await screen.findByText('Photographiez : Avant')).toBeTruthy();
    expect(screen.getByLabelText(fr.liveCapture.free.modeFree)).toBeTruthy();
  });
  it('tour libre : montre ce que l\'IA a reconnu sur la dernière photo', async () => {
    mockState.photos = [{ id: 'p1', angle: 'lateral_droit', kind: 'face', seq: 1, validation: 'valide', detectedFace: 'arriere', rejectReason: null }];
    await renderScreen();
    expect(await screen.findByText('Dernière photo reconnue : Arrière')).toBeTruthy();
  });
  it('IA indisponible (photo non reconnue) : mode guidé automatique et avertissement honnête', async () => {
    mockState.photos = [{ id: 'p1', angle: 'avant', kind: 'face', seq: 1, validation: 'non_verifiee', detectedFace: null, rejectReason: null }];
    await renderScreen();
    expect(await screen.findByText(fr.liveCapture.free.unrecognized)).toBeTruthy();
    expect(screen.queryByText(fr.liveCapture.free.hint)).toBeNull();
    expect(screen.getByText('Photographiez : Avant-droit (3/4)')).toBeTruthy();
  });
  it('« Pourquoi ? » : nomme le modèle retiré par Google', async () => {
    mockState.photos = [{ id: 'p1', angle: 'avant', kind: 'face', seq: 1, validation: 'non_verifiee', detectedFace: null, rejectReason: null }];
    mockState.diagnose.mockResolvedValue({ cause: 'model_unavailable', model: 'gemini-2.5-flash-lite' });
    await renderScreen();
    await fireEvent.press(await screen.findByText(fr.liveCapture.diagnosis.why));
    expect(await screen.findByText(/« gemini-2\.5-flash-lite » n'est pas disponible/)).toBeTruthy();
  });
  it('« Pourquoi ? » : donne la vraie cause quand l\'IA ne reconnaît pas le côté', async () => {
    mockState.photos = [{ id: 'p1', angle: 'avant', kind: 'face', seq: 1, validation: 'non_verifiee', detectedFace: null, rejectReason: null }];
    mockState.diagnose.mockResolvedValue({ cause: 'ocr_disabled', model: null });
    await renderScreen();
    await fireEvent.press(await screen.findByText(fr.liveCapture.diagnosis.why));
    expect(await screen.findByText(fr.liveCapture.diagnosis.ocr_disabled)).toBeTruthy();
    expect(mockState.diagnose).toHaveBeenCalledWith('p1');
  });
  it('tour terminé, photos encore en route : on passe à la suite sans attendre (l\'envoi continue en arrière-plan)', async () => {
    mockState.photos = ['avant', 'avant_droit', 'lateral_droit', 'arriere_droit', 'arriere', 'arriere_gauche', 'lateral_gauche', 'avant_gauche'].map((angle, i) => ({ id: `p${i}`, angle, kind: 'face', seq: 1, validation: 'valide', detectedFace: angle === 'lateral_droit' ? 'droite' : angle === 'lateral_gauche' ? 'gauche' : angle, rejectReason: null }));
    mockState.pending = 2;
    await renderScreen();
    expect(await screen.findByText(/Envoi des photos en arrière-plan \(2 restante\(s\)\)/)).toBeTruthy();
    await fireEvent.press(screen.getByText(fr.liveCapture.zoom.skip));
    expect(mockRouter.replace).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/inspection/roues' }));
    mockState.pending = 0;
  });
  it('tour libre : photo en attente = côté « en analyse »', async () => {
    mockState.queued = [{ inspectionId: 'insp1', angle: 'avant', kind: 'face', seq: 1 }];
    await renderScreen();
    expect(await screen.findByLabelText('Avant : en analyse')).toBeTruthy();
    expect(screen.getByText(fr.liveCapture.free.analysing)).toBeTruthy();
  });
  it('tour libre : la dernière photo refusée est expliquée', async () => {
    mockState.photos = [{ id: 'p1', angle: 'avant', kind: 'face', seq: 1, validation: 'refusee', detectedFace: null, rejectReason: 'too_dark' }];
    await renderScreen();
    expect(await screen.findByText(/Photo refusée : Trop sombre/)).toBeTruthy();
  });

  it('les 8 angles pris : écran des gros plans facultatifs', async () => {
    mockState.photos = ['avant', 'avant_droit', 'lateral_droit', 'arriere_droit', 'arriere', 'arriere_gauche', 'lateral_gauche', 'avant_gauche'].map((angle, i) => ({ id: `p${i}`, angle, kind: 'face', seq: 1, validation: 'valide', detectedFace: null, rejectReason: null }));
    await renderScreen();
    expect(await screen.findByText(fr.liveCapture.zoom.add)).toBeTruthy();
    expect(screen.getByText(fr.liveCapture.zoom.skip)).toBeTruthy();
    await fireEvent.press(screen.getByText(fr.liveCapture.zoom.skip));
    expect(mockRouter.replace).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/inspection/roues' }));
  });

  it('gros plan : angle detail_zoom, type closeup', async () => {
    mockState.photos = ['avant', 'avant_droit', 'lateral_droit', 'arriere_droit', 'arriere', 'arriere_gauche', 'lateral_gauche', 'avant_gauche'].map((angle, i) => ({ id: `p${i}`, angle, kind: 'face', seq: 1, validation: 'valide', detectedFace: null, rejectReason: null }));
    await renderScreen();
    await fireEvent.press(await screen.findByText(fr.liveCapture.zoom.add));
    await act(async () => { await fireEvent.press(await screen.findByLabelText(fr.liveCapture.capture)); });
    expect(mockState.captured.mock.calls[0][0]).toMatchObject({ angle: 'detail_zoom', kind: 'closeup' });
  });

  describe('calque de la photo de départ (retour)', () => {
    it('affiche la photo de départ de l\'angle courant, réglable puis masquable avec le bouton rapide', async () => {
      mockState.refs = { avant: 'https://x/avant.jpg' };
      await renderScreen(simpleEngine, 'retour');
      await goGuided();
      const overlay = await screen.findByTestId('departure-overlay');
      expect(overlay.props.source).toEqual({ uri: 'https://x/avant.jpg' });
      expect(overlay.props.style.opacity).toBe(0.4);
      expect(screen.getByText('Départ 40 %')).toBeTruthy();
      await fireEvent.press(screen.getByLabelText(fr.liveCapture.overlay.button));
      expect(screen.getByText('Départ 65 %')).toBeTruthy();
      await fireEvent.press(screen.getByLabelText(fr.liveCapture.overlay.button));
      await fireEvent.press(screen.getByLabelText(fr.liveCapture.overlay.button));
      expect(screen.getByText(fr.liveCapture.overlay.off)).toBeTruthy();
      expect(screen.queryByTestId('departure-overlay')).toBeNull();
    });
    it('hors ligne ou sans photo de départ : aucun calque ni bouton, l\'écran fonctionne normalement', async () => {
      mockState.refs = {};
      await renderScreen(simpleEngine, 'retour');
      await goGuided();
      expect(await screen.findByText('Photographiez : Avant')).toBeTruthy();
      expect(screen.queryByTestId('departure-overlay')).toBeNull();
      expect(screen.queryByLabelText(fr.liveCapture.overlay.button)).toBeNull();
      expect(screen.getByLabelText(fr.liveCapture.capture).props.accessibilityState.disabled).toBe(false);
    });
    it('photo de départ qui ne charge pas : le calque et le bouton disparaissent', async () => {
      mockState.refs = { avant: 'https://x/cassee.jpg' };
      await renderScreen(simpleEngine, 'retour');
      await goGuided();
      const overlay = await screen.findByTestId('departure-overlay');
      await act(async () => { overlay.props.onError(); });
      expect(screen.queryByTestId('departure-overlay')).toBeNull();
      expect(screen.queryByLabelText(fr.liveCapture.overlay.button)).toBeNull();
    });
    it('au départ : jamais de calque', async () => {
      mockState.refs = { avant: 'https://x/avant.jpg' };
      await renderScreen(simpleEngine, 'depart');
      await goGuided();
      await screen.findByText('Photographiez : Avant');
      expect(screen.queryByTestId('departure-overlay')).toBeNull();
    });
  });

  describe('build natif : voiture détectée en direct', () => {
    it('affiche un cadre qui suit la voiture et dit de reculer quand elle est coupée', async () => {
      await renderScreen(liveEngine({ x: 0, y: 0.4, w: 0.95, h: 0.2 }));
      expect(await screen.findByText(fr.liveCapture.msg.moveBack)).toBeTruthy();
      expect(screen.getByTestId('car-box')).toBeTruthy();
      expect(screen.getByLabelText(fr.liveCapture.capture).props.accessibilityState.disabled).toBe(true);
    });
    it('voiture bien cadrée : message « maintenez », bouton libre', async () => {
      await renderScreen(liveEngine({ x: 0.1, y: 0.4, w: 0.8, h: 0.2 }));
      expect(await screen.findByText(fr.liveCapture.msg.hold)).toBeTruthy();
      expect(screen.getByLabelText(fr.liveCapture.capture).props.accessibilityState.disabled).toBe(false);
    });
    it('aucune voiture détectée : consigne « alignez la voiture », pas de cadre', async () => {
      await renderScreen(liveEngine(null));
      expect(await screen.findByText(fr.liveCapture.msg.noVehicle)).toBeTruthy();
      expect(screen.queryByTestId('car-box')).toBeNull();
    });
    it('trop loin / décentrée', async () => {
      await renderScreen(liveEngine({ x: 0.3, y: 0.4, w: 0.4, h: 0.2 }));
      expect(await screen.findByText(fr.liveCapture.msg.moveCloser)).toBeTruthy();
    });
  });
});
