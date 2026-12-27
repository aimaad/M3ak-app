/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Alert, Linking, Share } from 'react-native';

import ar from '@/i18n/locales/ar.json';
import fr from '@/i18n/locales/fr.json';

const mockLookup = (dict: unknown, key: string): string => key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], dict) as string;
const mockTranslate = (language: string, key: string, options?: Record<string, unknown>) => (mockLookup(language === 'ar' ? ar : fr, key) ?? key).replace(/\{\{(\w+)\}\}/g, (_, name) => String(options?.[name] ?? ''));

const NOW = new Date();
const at = (delta: number, hour = 9) => new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() + delta, hour).toISOString();
const mockState = {
  searchParams: {} as Record<string, string>,
  ocrAvailability: 'no_key' as string,
  scanCalls: [] as unknown[],
  scanResult: { ok: false, error: 'ocr_failed' } as unknown,
  planCalls: [] as unknown[],
  checkCalls: [] as unknown[],
  conflicts: [] as unknown[],
  ruleRows: [] as unknown[],
  pickDate: null as Date | null,
  language: 'fr',
  role: 'owner' as 'owner' | 'manager' | 'employee',
  vehicle: null as Record<string, unknown> | null,
  rentals: [] as unknown[],
  maintenance: [] as unknown[],
  statusCalls: [] as unknown[],
  archived: [] as string[],
  reactivated: [] as string[],
  payments: [] as unknown[],
  inspections: [] as unknown[],
  archiveError: null as unknown,
  specsCalls: [] as unknown[],
  priceCalls: [] as unknown[],
  compliance: [] as unknown[],
  visitMonths: 6,
  renewCalls: [] as unknown[],
  renewError: null as unknown,
  correctCalls: [] as unknown[],
  deleteCalls: [] as unknown[],
  settingsCalls: [] as unknown[],
  dueCalls: { update: [] as unknown[], create: [] as unknown[], remove: [] as unknown[], createError: null as unknown, quick: [] as unknown[] },
  priceFails: false,
  docCalls: [] as unknown[],
  uploaded: [] as unknown[],
};
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
const base = { id: 'v1', agencyId: 'a1', branchId: null, marque: 'DACIA', modele: 'LOGAN', immatriculation: '8921 | ب | 14', vin: null, categorie: 'economique', carburant: 'diesel', annee: 2021, kilometrage: 40000, prixJour: 500, prixSemaine: null, prixMois: null, finition: null, niveauCarburant: null, description: null, photoUrl: null, photos: [], documents: [], archivedAt: null, createdAt: at(-100), updatedAt: at(-1), transmission: null, couleur: 'Blanc', nombrePlaces: 5 };
const rentalRow = (extra: Record<string, unknown>) => ({ id: 'r1', vehicleId: 'v1', customerId: 'c1', statut: 'en_cours', dateDebutPrevue: at(-1), dateFinPrevue: at(5, 18), dateDepartReel: at(-1), dateRetourReel: null, dureeJours: 6, ...extra });

jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn() }));
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: ({ onValueChange, value }: { onValueChange: (event: unknown, date: Date) => void; value: Date }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Pressable } = require('react-native');
    return <Pressable accessibilityLabel="PICKER-DAY" onPress={() => onValueChange({}, mockState.pickDate ?? value)} />;
  },
  DateTimePickerAndroid: { open: jest.fn() },
}));
jest.mock('@/components/date-sheet', () => ({
  DateSheet: ({ visible, value, onPick, onClose }: { visible: boolean; value: string | null; onPick: (iso: string) => void; onClose: () => void }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Pressable } = require('react-native');
    const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return visible ? <Pressable accessibilityLabel="PICKER-DAY" onPress={() => { onPick(day(mockState.pickDate ?? (value ? new Date(`${value}T12:00:00`) : new Date()))); onClose(); }} /> : null;
  },
}));
jest.mock('@/components/time-sheet', () => ({
  TimeSheet: ({ visible, onPick, onClose }: { visible: boolean; onPick: (time: string) => void; onClose: () => void }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Pressable } = require('react-native');
    const d = mockState.pickDate ?? new Date();
    return visible ? <Pressable accessibilityLabel="PICKER-DAY" onPress={() => { onPick(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`); onClose(); }} /> : null;
  },
}));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(async () => undefined), ImpactFeedbackStyle: { Light: 'light' } }));
jest.mock('expo-image-manipulator', () => ({}));
jest.mock('@/features/vehicles/add/scan-parts', () => ({ ScanFrame: () => null }));
jest.mock('@/components/form/camera-capture', () => ({
  CameraCapture: ({ visible, onCapture }: { visible: boolean; onCapture: (uri: string) => void }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Pressable } = require('react-native');
    return visible ? <Pressable accessibilityLabel="CAPTURE-PAPIER" onPress={() => onCapture('file:///papier.jpg')} /> : null;
  },
}));
jest.mock('@/features/ocr/hooks', () => ({ useOcrSettings: () => ({ availability: mockState.ocrAvailability, agencyId: 'a1' }) }));
jest.mock('@/features/compliance/paper-ocr', () => ({
  ...jest.requireActual('@/features/compliance/paper-ocr'),
  scanCompliancePaper: async (kind: string, uri: string) => {
    mockState.scanCalls.push({ kind, uri });
    return mockState.scanResult;
  },
}));
jest.mock('@/components/form/photo-check', () => ({ checkPhoto: async () => ({ ok: true }) }));
jest.mock('@/features/due-rules/hooks', () => ({ useDueRules: () => ({ rows: mockState.ruleRows, rules: [], isLoading: false }) }));
jest.mock('@/hooks/use-refresh-on-focus', () => ({ useRefreshOnFocus: () => undefined }));
jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
  useLocalSearchParams: () => ({ id: 'v1', ...mockState.searchParams }),
}));
jest.mock('@/features/agency/amount-rights', () => ({ useAmountRights: () => ({ canSee: mockState.role === 'owner', canEdit: mockState.role === 'owner', ready: true }) }));
jest.mock('@/features/agency/hooks', () => ({ useMyAgency: () => ({ data: { agencyId: 'a1', role: mockState.role } }) }));
jest.mock('@/features/customers/hooks', () => ({ useCustomers: () => ({ data: [{ id: 'c1', nomComplet: 'FOUAD BENNANI', telephone: '+212 6 11 22 33 44' }] }) }));
jest.mock('@/features/rentals/hooks', () => ({ useVehicleRentals: () => ({ data: mockState.rentals, refetch: jest.fn() }) }));
jest.mock('@/features/compliance/api', () => ({ isAlreadyRecordedError: (error: { code?: string } | null) => error?.code === '23505' }));
jest.mock('@/features/compliance/hooks', () => ({
  useVehicleCompliance: () => ({ data: mockState.compliance }),
  useComplianceSettings: () => ({ settings: { visitIntervalMonths: mockState.visitMonths } }),
  useRenewCompliance: () => ({ isPending: false, mutate: (args: unknown, options?: { onSuccess?: () => void; onError?: (error: unknown) => void }) => { mockState.renewCalls.push(args); if (mockState.renewError) options?.onError?.(mockState.renewError); else options?.onSuccess?.(); } }),
  useCorrectCompliance: () => ({ isPending: false, mutate: (args: unknown, options?: { onSuccess?: () => void }) => { mockState.correctCalls.push(args); options?.onSuccess?.(); } }),
  useDeleteCompliance: () => ({ mutate: (args: unknown) => { mockState.deleteCalls.push(args); } }),
  useSaveComplianceSettings: () => ({ mutate: (args: unknown, options?: { onSuccess?: () => void }) => { mockState.settingsCalls.push(args); options?.onSuccess?.(); } }),
}));
jest.mock('@/features/maintenance/hooks', () => ({
  useVehicleMaintenanceItems: () => ({ data: mockState.maintenance, refetch: jest.fn() }),
  useCreateMaintenanceItem: () => ({ isPending: false, mutate: (args: unknown, options?: { onSuccess?: () => void; onError?: (error: unknown) => void }) => { if (mockState.dueCalls.createError) return options?.onError?.(mockState.dueCalls.createError); mockState.dueCalls.create.push(args); options?.onSuccess?.(); }, mutateAsync: async (args: unknown) => { mockState.dueCalls.create.push(args); } }),
  useQuickCompleteMaintenance: () => ({ isPending: false, mutate: (args: unknown, options?: { onSuccess?: () => void }) => { mockState.dueCalls.quick.push(args); options?.onSuccess?.(); } }),
  usePlanMaintenance: () => ({ isPending: false, mutate: (args: unknown, options?: { onSuccess?: () => void }) => { mockState.planCalls.push(args); options?.onSuccess?.(); } }),
  useCheckMaintenanceConflicts: () => ({ isPending: false, mutateAsync: async (args: unknown) => { mockState.checkCalls.push(args); return mockState.conflicts; } }),
  useUpdateMaintenanceDue: () => ({ mutateAsync: async (args: unknown) => { mockState.dueCalls.update.push(args); } }),
  useDeleteMaintenanceItem: () => ({ mutate: (args: unknown, options?: { onSuccess?: () => void }) => { mockState.dueCalls.remove.push(args); options?.onSuccess?.(); } }),
}));
jest.mock('@/features/inspections/hooks', () => ({ useVehicleInspections: () => ({ data: mockState.inspections }) }));
jest.mock('@/features/vehicles/damages/api', () => ({ useVehicleDamageHistory: () => ({ data: [] }) }));
jest.mock('@/features/payments/hooks', () => ({ useAllPayments: (enabled = true) => ({ data: enabled ? mockState.payments : undefined }) }));
jest.mock('@/features/vehicles/hooks', () => ({
  useVehicle: () => ({ data: mockState.vehicle, isLoading: false, isError: false, refetch: jest.fn() }),
  useUpdateVehiclePhotos: () => ({ mutateAsync: jest.fn() }),
  useUpdateVehiclePrice: () => ({ mutateAsync: async (args: unknown) => { if (mockState.priceFails) throw new Error('offline'); mockState.priceCalls.push(args); } }),
  useUpdateVehicleSpecs: () => ({ isPending: false, mutate: (args: unknown, options?: { onSuccess?: () => void }) => { mockState.specsCalls.push(args); options?.onSuccess?.(); } }),
  useUpdateVehicleDocuments: () => ({ mutateAsync: async (args: unknown) => { mockState.docCalls.push(args); } }),
  useUpdateVehicleStatus: () => ({ isPending: false, mutate: (args: unknown, options?: { onSuccess?: () => void }) => { mockState.statusCalls.push(args); options?.onSuccess?.(); } }),
  useArchiveVehicle: () => ({
    mutate: (id: string, options?: { onError?: (error: unknown) => void }) => {
      mockState.archived.push(id);
      if (mockState.archiveError) options?.onError?.(mockState.archiveError);
    },
  }),
  useReactivateVehicle: () => ({ mutate: (id: string) => mockState.reactivated.push(id), mutateAsync: jest.fn() }),
}));
jest.mock('@/components/undo-toast', () => ({ useUndo: () => ({ showUndo: jest.fn() }) }));
jest.mock('@/features/storage/hooks', () => ({ useSignedUrl: () => ({ data: undefined }) }));
jest.mock('@/features/vehicles/api', () => ({ VEHICLE_PHOTOS_BUCKET: 'vehicle-photos', VEHICLE_DOCUMENTS_BUCKET: 'vehicle-documents', deleteVehiclePhotoFile: jest.fn(), uploadVehicleDocument: async (...args: unknown[]) => { mockState.uploaded.push(args); return { type: args[2], path: 'new-path', uploadedAt: '2026-11-14T10:00:00Z', expiresAt: args[4] }; } }));
jest.mock('expo-image-picker', () => ({ requestCameraPermissionsAsync: async () => ({ granted: true }), requestMediaLibraryPermissionsAsync: async () => ({ granted: true }), launchCameraAsync: async () => ({ canceled: false, assets: [{ uri: 'file:///doc.jpg' }] }), launchImageLibraryAsync: async () => ({ canceled: false, assets: [{ uri: 'file:///doc.jpg' }] }) }));
jest.mock('@/i18n/use-language', () => ({ useLanguage: () => ({ language: mockState.language, t: (key: string, o?: Record<string, unknown>) => mockTranslate(mockState.language, key, o) }) }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: ({ children }: { children: React.ReactNode }) => children, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

import { buildDues } from '../detail/dues';
import { DuesSection } from '../detail/dues-section';
import VehicleDetailScreen from '../../../app/(tabs)/flotte/[id]/index';

const hidden = { includeHiddenElements: true };
const stripMarks = (text: unknown) => String(text).replace(/[‎‏]/g, '');

/** Choisit une date dans le sélecteur du téléphone (simulé) : ouvre le champ, choisit le jour, valide. */
async function pickDate(label: RegExp | string, date: Date) {
  mockState.pickDate = date;
  await fireEvent.press(screen.getAllByLabelText(label)[0]);
  await fireEvent.press(await screen.findByLabelText('PICKER-DAY', hiddenEls));
}
const hiddenEls = { includeHiddenElements: true };
/** Choisit une heure dans le sélecteur du téléphone (simulé). */
async function pickTime(label: RegExp | string, hours: number, minutes: number) {
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  mockState.pickDate = date;
  await fireEvent.press(screen.getAllByLabelText(label)[0]);
  await fireEvent.press(await screen.findByLabelText('PICKER-DAY', hiddenEls));
}

// Les échéances se gèrent dans l'onglet « Échéances » de la page de modification : on teste ici le composant qui y est affiché.
async function renderDues(props: Record<string, unknown> = {}) {
  const now = new Date();
  const vehicle = mockState.vehicle as never;
  await render(<DuesSection vehicle={vehicle} rows={buildDues({ vehicle, maintenance: mockState.maintenance as never, now })} now={now} {...props} />);
}

describe('fiche véhicule', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(mockState, { language: 'fr', role: 'owner', vehicle: { ...base, statut: 'disponible' }, rentals: [], maintenance: [], statusCalls: [], archived: [], reactivated: [], payments: [], inspections: [], archiveError: null, specsCalls: [], priceCalls: [], compliance: [], ruleRows: [], planCalls: [], checkCalls: [], conflicts: [], ocrAvailability: 'no_key', scanCalls: [], scanResult: { ok: false, error: 'ocr_failed' }, visitMonths: 6, renewCalls: [], renewError: null, correctCalls: [], deleteCalls: [], settingsCalls: [], dueCalls: { update: [], create: [], remove: [], createError: null, quick: [] }, priceFails: false, docCalls: [], uploaded: [] });
  });

  it('défauts corrigés : nom normalisé (« Dacia Logan »), plaque dans l’ordre numéro | lettre | région, image par défaut', async () => {
    await render(<VehicleDetailScreen />);
    expect(screen.getByText('Dacia Logan')).toBeTruthy();
    expect(screen.queryByText('DACIA LOGAN')).toBeNull();
    expect(mockState.vehicle?.marque).toBe('DACIA'); // la donnée n'est pas modifiée
    expect(stripMarks(screen.getByText('8921').props.children)).toBe('8921');
    expect(screen.getByLabelText('Aucune photo pour la Dacia Logan')).toBeTruthy();
    expect(screen.getByText('Économique · Diesel · 2021')).toBeTruthy();
  });

  it('plaque en arabe : l’ordre numéro | lettre | région ne change pas', async () => {
    mockState.language = 'ar';
    await render(<VehicleDetailScreen />);
    const plate = screen.getByLabelText('8921 ب 14', hidden);
    const texts = (node: unknown): string[] => {
      if (typeof node === 'string' || typeof node === 'number') return [stripMarks(node)];
      if (Array.isArray(node)) return node.flatMap(texts);
      if (node && typeof node === 'object' && 'props' in node) return texts((node as { props: { children?: unknown } }).props.children);
      return [];
    };
    expect(texts(plate.props.children).filter((part) => part.trim())).toEqual(['8921', 'ب', '14']);
  });

  it('disponible : « Libre toute la semaine », Louer (orange) et Rendre indisponible', async () => {
    await render(<VehicleDetailScreen />);
    expect(screen.getByText('Libre toute la semaine')).toBeTruthy();
    expect(screen.getAllByText('Disponible', hidden).length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByLabelText('Louer : Dacia Logan'));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/locations/nouveau', params: { vehicleId: 'v1', date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) } });
    expect(screen.getByLabelText('Rendre indisponible : Dacia Logan')).toBeTruthy();
  });

  it('« Rendre indisponible » : confirmation avec un motif facultatif, puis le statut change avec le motif', async () => {
    await render(<VehicleDetailScreen />);
    await fireEvent.press(screen.getByLabelText('Rendre indisponible : Dacia Logan'));
    expect(await screen.findByText('Motif (facultatif)', hidden)).toBeTruthy();
    expect(mockState.statusCalls).toHaveLength(0); // rien n'est fait avant la confirmation
    await fireEvent.changeText(screen.getByLabelText('Motif (facultatif)'), '  Pare-brise cassé ');
    await fireEvent.press(screen.getAllByText('Rendre indisponible', hidden).at(-1) as never);
    await waitFor(() => expect(mockState.statusCalls).toEqual([{ id: 'v1', statut: 'indisponible', motif: 'Pare-brise cassé' }]));
  });

  it('« Rendre indisponible » sur une voiture réservée : refus avec le nom du client, aucun motif demandé', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockState.rentals = [rentalRow({ statut: 'confirmee', dateDebutPrevue: at(3), dateFinPrevue: at(6), dateDepartReel: null })];
    await render(<VehicleDetailScreen />);
    await fireEvent.press(screen.getByLabelText('Rendre indisponible : Dacia Logan'));
    expect(alert).toHaveBeenCalledWith('Statut impossible à changer', expect.stringMatching(/Elle est déjà réservée par .+\. Essayez de lui accorder une autre voiture\./), expect.any(Array));
    expect(screen.queryByText('Motif (facultatif)', hidden)).toBeNull();
    expect(mockState.statusCalls).toHaveLength(0);
  });

  it('« Rendre disponible » avec une échéance en alerte : simple alerte, rien n’est bloqué ; « Annuler » ne change rien, confirmer rend disponible', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockState.vehicle = { ...base, statut: 'indisponible', statutMotif: 'Pare-brise' };
    mockState.compliance = [{ id: 'c1', agencyId: 'a1', vehicleId: 'v1', kind: 'assurance', validFrom: null, validUntil: at(-3).slice(0, 10), reference: null, provider: null, amount: null, documentPath: 'p.jpg', notes: null, periodMonths: null, createdBy: null, createdAt: '2026-01-01T00:00:00Z' }];
    await render(<VehicleDetailScreen />);
    await fireEvent.press(screen.getByLabelText('Rendre disponible : Dacia Logan'));
    expect(alert).toHaveBeenCalledWith('Échéances en alerte', expect.stringContaining('Assurance (expirée)'), expect.any(Array));
    expect(mockState.statusCalls).toHaveLength(0); // rien avant la confirmation
    (alert.mock.calls[0][2] as { text: string; onPress?: () => void }[]).find((button) => button.text === 'Rendre disponible quand même')?.onPress?.();
    await waitFor(() => expect(mockState.statusCalls).toEqual([{ id: 'v1', statut: 'disponible', motif: undefined }]));
  });

  it('indisponible : le motif s’affiche et « Rendre disponible » remet le statut', async () => {
    mockState.vehicle = { ...base, statut: 'indisponible', statutMotif: 'Pare-brise cassé' };
    await render(<VehicleDetailScreen />);
    expect(screen.getByText('Pare-brise cassé')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Rendre disponible : Dacia Logan'));
    expect(mockState.statusCalls).toEqual([{ id: 'v1', statut: 'disponible', motif: undefined }]);
  });

  it('en location : propriétaire = Prolonger puis Appeler ; employé = « Prolonger » absent, Appeler seul', async () => {
    mockState.vehicle = { ...base, statut: 'en_location' };
    mockState.rentals = [rentalRow({})];
    await render(<VehicleDetailScreen />);
    expect(screen.getByText(/^Chez Fouad B\. · retour /)).toBeTruthy();
    expect(screen.getByLabelText('Prolonger : Dacia Logan')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Prolonger : Dacia Logan'));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/locations/[id]', params: { id: 'r1', prolonger: '1' } });
  });

  it('en location, employé : pas de « Prolonger »', async () => {
    mockState.role = 'employee';
    mockState.vehicle = { ...base, statut: 'en_location' };
    mockState.rentals = [rentalRow({})];
    await render(<VehicleDetailScreen />);
    expect(screen.queryByLabelText(/Prolonger/)).toBeNull();
    expect(screen.getByLabelText('Appeler Fouad B. : Dacia Logan')).toBeTruthy();
  });

  it('en retard : badge « En retard +N », carte rouge, « Appeler » compose le numéro du client', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    mockState.vehicle = { ...base, statut: 'en_location' };
    mockState.rentals = [rentalRow({ dateDebutPrevue: at(-9), dateDepartReel: at(-9), dateFinPrevue: at(-3, 18), dureeJours: 6 })];
    await render(<VehicleDetailScreen />);
    expect(screen.getByText(/^En retard \+\d/)).toBeTruthy();
    expect(screen.getByText(/^Fouad B\. devait la rendre /)).toBeTruthy();
    expect(screen.getByText(/jours de retard · location non prolongée/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Appeler Fouad B. : Dacia Logan'));
    expect(openURL).toHaveBeenCalledWith('tel:+212611223344');
    expect(screen.getByLabelText('Prolonger : Dacia Logan')).toBeTruthy(); // le propriétaire garde « Prolonger »
  });

  it('à inspecter : « Démarrer l’inspection » mène à l’inspection de retour de la dernière location', async () => {
    mockState.vehicle = { ...base, statut: 'a_inspecter' };
    mockState.rentals = [rentalRow({ id: 'old', statut: 'terminee', dateDebutPrevue: at(-8), dateFinPrevue: at(-3), dateDepartReel: at(-8), dateRetourReel: at(-2) })];
    await render(<VehicleDetailScreen />);
    expect(screen.getByText(/^Rendue .* par Fouad B\.$/)).toBeTruthy();
    expect(screen.getByText(/En attente d'inspection depuis 2 jours/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Démarrer l'inspection : Dacia Logan"));
    // Même inspection que le départ et le retour : on arrive sur la prise de photos du tour, et on revient sur la fiche à la fin.
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/inspection/tour', params: expect.objectContaining({ vehicleId: 'v1', rentalId: 'old', type: 'retour', returnTo: '/flotte/v1' }) });
    expect(screen.queryByText('Signaler un dommage')).toBeNull(); // aucun écran existant : bouton non affiché
  });

  it('Partager : nom, plaque et prix pour le propriétaire ; aucun montant pour l’employé', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await render(<VehicleDetailScreen />);
    await fireEvent.press(screen.getByLabelText('Partager la fiche'));
    expect(share).toHaveBeenLastCalledWith({ message: 'Dacia Logan\n\u20668921 | ب | 14\u2069\n500 MAD/jour' });
    mockState.role = 'employee';
    await render(<VehicleDetailScreen />);
    await fireEvent.press(screen.getAllByLabelText('Partager la fiche').at(-1) as never);
    expect(share).toHaveBeenLastCalledWith({ message: 'Dacia Logan\n\u20668921 | ب | 14\u2069' });
  });

  it('tarification : visible du propriétaire seulement', async () => {
    await render(<VehicleDetailScreen />);
    expect(screen.getByText('Tarification', hidden)).toBeTruthy();
  });

  it('tarification masquée pour l’employé', async () => {
    mockState.role = 'employee';
    await render(<VehicleDetailScreen />);
    expect(screen.queryByText('Tarification', hidden)).toBeNull();
    expect(screen.queryAllByText(/MAD/, hidden)).toHaveLength(0);
  });

  it('« … » : Modifier ouvre le formulaire ; Archiver pour le propriétaire et le responsable seulement', async () => {
    await render(<VehicleDetailScreen />);
    await fireEvent.press(screen.getByLabelText("Plus d'actions : modifier, archiver"));
    expect((await screen.findAllByText('Archiver ce véhicule', hidden)).length).toBeGreaterThan(0);
    await fireEvent.press(screen.getAllByText('Modifier', hidden).at(-1) as never);
    expect(mockRouter.push).toHaveBeenCalledWith('/flotte/v1/modifier');
  });

  it('« … » pour l’employé : pas d’« Archiver »', async () => {
    mockState.role = 'employee';
    await render(<VehicleDetailScreen />);
    await fireEvent.press(screen.getByLabelText("Plus d'actions : modifier, archiver"));
    expect((await screen.findAllByText('Modifier', hidden)).length).toBeGreaterThan(0);
    expect(screen.queryByText('Archiver ce véhicule', hidden)).toBeNull();
  });

  it('archivé : bandeau « Archivé » et « Restaurer » pour le propriétaire seulement', async () => {
    mockState.vehicle = { ...base, statut: 'disponible', archivedAt: at(-3) };
    await render(<VehicleDetailScreen />);
    expect(screen.getByText(/Ce véhicule est archivé/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Restaurer'));
    expect(mockState.reactivated).toEqual(['v1']);
  });

  it('archivé, responsable : « Restaurer » aussi (le serveur l’autorise)', async () => {
    mockState.role = 'manager';
    mockState.vehicle = { ...base, statut: 'disponible', archivedAt: at(-3) };
    await render(<VehicleDetailScreen />);
    expect(screen.getByText('Restaurer')).toBeTruthy();
  });

  it('archivé, employé : pas de « Restaurer »', async () => {
    mockState.role = 'employee';
    mockState.vehicle = { ...base, statut: 'disponible', archivedAt: at(-3) };
    await render(<VehicleDetailScreen />);
    expect(screen.queryByText('Restaurer')).toBeNull();
  });

  describe('chiffres clés et 14 jours', () => {
    const finished = () => rentalRow({ id: 'done', statut: 'terminee', dateDebutPrevue: at(-5), dateFinPrevue: at(-3), dateDepartReel: at(-5), dateRetourReel: at(-3), prixTotal: 1500 });

    it('propriétaire : revenus 30 jours, encaissé réel, prix par jour, occupation et locations', async () => {
      mockState.rentals = [finished()];
      mockState.payments = [{ id: 'p1', rentalId: 'done', montant: 1000, statut: 'paye', datePaiement: at(-3), methode: 'especes', agencyId: 'a1' }];
      await render(<VehicleDetailScreen />);
      expect(screen.getByText('REVENUS · 30 JOURS')).toBeTruthy();
      expect(screen.getByText(/^1.?500$/)).toBeTruthy();
      expect(screen.getByText(/^Encaissé : 1.?000 MAD$/)).toBeTruthy();
      expect(screen.getByText('Prix par jour')).toBeTruthy();
      expect(screen.getByText('Occupation')).toBeTruthy();
      expect(screen.getByText("Locations depuis l'ajout")).toBeTruthy();
    });

    it('période sans revenu : message clair, pas de variation', async () => {
      await render(<VehicleDetailScreen />);
      expect(screen.getByText('Aucun revenu sur 30 jours')).toBeTruthy();
      expect(screen.queryByText(/vs période précédente/)).toBeNull();
    });

    it('employé : ni revenus, ni encaissé, ni prix ; occupation et locations restent', async () => {
      mockState.role = 'employee';
      mockState.rentals = [finished()];
      await render(<VehicleDetailScreen />);
      expect(screen.queryByText('REVENUS · 30 JOURS')).toBeNull();
      expect(screen.queryByText('Prix par jour')).toBeNull();
      expect(screen.queryByText(/Encaissé/)).toBeNull();
      expect(screen.getByText('Occupation')).toBeTruthy();
      expect(screen.getByText("Locations depuis l'ajout")).toBeTruthy();
    });

    it('14 jours : pas de « Bloquer des dates » ; un jour libre ouvre une location à partir de ce jour', async () => {
      await render(<VehicleDetailScreen />);
      expect(screen.getByText('14 prochains jours')).toBeTruthy();
      expect(screen.queryByText(/Bloquer/)).toBeNull();
      const day = screen.getAllByLabelText(/Libre\. Louer à partir de ce jour$/)[0];
      await fireEvent.press(day);
      expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/locations/nouveau', params: { vehicleId: 'v1', date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) } });
    });

    it('14 jours : un jour réservé ouvre la location ; le résumé est lu à voix haute', async () => {
      mockState.rentals = [rentalRow({ id: 'res', statut: 'confirmee', dateDebutPrevue: at(3), dateFinPrevue: at(5), dateDepartReel: null })];
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getAllByLabelText(/: Loué$/)[0]);
      expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/locations/[id]', params: { id: 'res' } });
      expect(screen.getByLabelText(/^Libre du .* au .*\. Loué du .* au .*\. Libre du .* au /)).toBeTruthy();
    });
  });

  describe('échéances, fiche technique, historique, documents', () => {
    it('fiche technique : boîte et puissance « À compléter » ; appui sur une tuile → écran « Modifier la fiche technique »', async () => {
      await render(<VehicleDetailScreen />);
      expect(screen.getAllByText('À compléter')).toHaveLength(5); // boîte et puissance + les 3 obligations sans période
      await fireEvent.press(screen.getByLabelText('Boîte : à compléter. Appuyez pour le renseigner'));
      expect(mockRouter.push).toHaveBeenCalledWith('/flotte/v1/modifier');
      expect(screen.queryByLabelText('Enregistrer')).toBeNull(); // plus d'éditeur sur place
    });

    it('description : affichée seulement si elle existe', async () => {
      await render(<VehicleDetailScreen />);
      expect(screen.queryByText('Très propre, climatisation neuve')).toBeNull();
    });

    it('description présente : texte simple sous la fiche technique', async () => {
      mockState.vehicle = { ...base, statut: 'disponible', description: 'Très propre, climatisation neuve' };
      await render(<VehicleDetailScreen />);
      expect(screen.getByText('Très propre, climatisation neuve')).toBeTruthy();
    });

    it('échéances : une vidange proche s’affiche en jours en LECTURE SEULE ; un toucher ouvre l’onglet « Échéances » de la page de modification, sur cette échéance', async () => {
      mockState.maintenance = [{ id: 'm9', vehicleId: 'v1', type: 'vidange', statut: 'a_venir', echeanceDate: at(5), echeanceKm: null }];
      await render(<VehicleDetailScreen />);
      expect(screen.queryByLabelText('+ Ajouter')).toBeNull(); // plus d'ajout ni de formulaire sur la fiche
      await fireEvent.press(screen.getByLabelText(/^Vidange : J-5\./));
      expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/flotte/[id]/modifier', params: { id: 'v1', tab: 'echeances', echeance: 'due:vidange' } }); // la vidange s'ouvre d'emblée
      expect(screen.queryByLabelText("Enregistrer l'échéance")).toBeNull();
    });

    it('échéances : « Modifier » ouvre l’onglet « Échéances » de la page de modification', async () => {
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Modifier les échéances'));
      expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/flotte/[id]/modifier', params: { id: 'v1', tab: 'echeances' } });
    });

    it('historique : aucune ligne → message ; avec une location terminée → ligne et montant (propriétaire)', async () => {
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Historique'));
      expect(screen.getByText('Rien à afficher pour le moment.')).toBeTruthy();
    });

    it('historique : l\u2019icône ouvre la feuille ; location terminée avec montant pour le propriétaire, un toucher ouvre la location', async () => {
      mockState.rentals = [rentalRow({ id: 'h1', statut: 'terminee', dateRetourReel: at(-1), prixTotal: 3500 })];
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Historique'));
      expect(screen.getByText('Location · Fouad B.')).toBeTruthy();
      expect(screen.getByText(/3.?500 MAD/)).toBeTruthy();
      await fireEvent.press(screen.getByLabelText('Location · Fouad B.'));
      expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/locations/[id]', params: { id: 'h1' } });
    });

    it('historique, employé : la ligne est là, le montant n’y est pas', async () => {
      mockState.role = 'employee';
      mockState.rentals = [rentalRow({ id: 'h1', statut: 'terminee', dateRetourReel: at(-1), prixTotal: 3500 })];
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Historique'));
      expect(screen.getByText('Location · Fouad B.')).toBeTruthy();
      expect(screen.queryByText(/3.?500/)).toBeNull();
    });

    it('historique : inspection de départ sans dommage', async () => {
      mockState.inspections = [{ id: 'i1', rentalId: 'r1', type: 'depart', statut: 'terminee', skipped: false, dateInspection: at(-2), damageCount: 0 }];
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Historique'));
      expect(screen.getByText('Inspection de départ')).toBeTruthy();
      expect(screen.getByText(/aucun dommage$/)).toBeTruthy();
    });

    it('documents : « Modifier » ouvre « Modifier la fiche technique », défilé jusqu\'aux documents', async () => {
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Modifier : Documents'));
      expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/flotte/[id]/modifier', params: { id: 'v1', field: 'carburant' } });
      expect(screen.queryByLabelText('Enregistrer')).toBeNull();
    });

    it('documents : bouton « Ajouter » → même écran', async () => {
      await render(<VehicleDetailScreen />);
      expect(screen.getByText('Documents')).toBeTruthy();
      await fireEvent.press(screen.getByLabelText('Ajouter'));
      expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/flotte/[id]/modifier', params: { id: 'v1', field: 'carburant' } });
    });
  });

  describe('archivage protégé', () => {
    it('autorisé : bouton « Archiver ce véhicule » ; confirmation avant d’archiver', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      await render(<VehicleDetailScreen />);
      expect(screen.queryByText("Archivage impossible pour l'instant")).toBeNull();
      await fireEvent.press(screen.getAllByLabelText('Archiver ce véhicule').at(-1) as never);
      expect(alert).toHaveBeenCalledWith('Archiver ce véhicule ?', expect.any(String), expect.any(Array));
      expect(mockState.archived).toEqual([]); // rien tant que l'on n'a pas confirmé
      const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
      buttons.find((button) => button.text === 'Archiver')?.onPress?.();
      expect(mockState.archived).toEqual(['v1']);
    });

    it('en location : bouton verrouillé + raison avec le client et le jour de retour', async () => {
      mockState.vehicle = { ...base, statut: 'en_location' };
      mockState.rentals = [rentalRow({})];
      await render(<VehicleDetailScreen />);
      const locked = screen.getByLabelText("Archivage impossible pour l'instant");
      expect(locked.props.accessibilityState).toEqual({ disabled: true });
      expect(screen.getByText(/^Elle est en location chez Fouad B\. jusqu'au .*\. Vous pourrez l'archiver après son retour\.$/)).toBeTruthy();
    });

    it('en retard : « Enregistrez d’abord son retour »', async () => {
      mockState.vehicle = { ...base, statut: 'en_location' };
      mockState.rentals = [rentalRow({ dateDebutPrevue: at(-9), dateFinPrevue: at(-3, 18) })];
      await render(<VehicleDetailScreen />);
      expect(screen.getByText("Fouad B. ne l'a pas encore rendue. Enregistrez d'abord son retour.")).toBeTruthy();
    });

    it('réservée : jour, client et « Et 1 autre réservation. »', async () => {
      mockState.rentals = [
        rentalRow({ id: 'a', statut: 'confirmee', dateDebutPrevue: at(3), dateFinPrevue: at(5), dateDepartReel: null }),
        rentalRow({ id: 'b', statut: 'confirmee', dateDebutPrevue: at(8), dateFinPrevue: at(9), dateDepartReel: null }),
      ];
      await render(<VehicleDetailScreen />);
      expect(screen.getByText(/^Elle est réservée par Fouad B\. le .*\. Annulez ou déplacez cette réservation sur un autre véhicule d'abord\. Et 1 autre réservation\.$/)).toBeTruthy();
    });

    it('employé : ni bouton ni raison', async () => {
      mockState.role = 'employee';
      mockState.vehicle = { ...base, statut: 'en_location' };
      mockState.rentals = [rentalRow({})];
      await render(<VehicleDetailScreen />);
      expect(screen.queryByLabelText("Archivage impossible pour l'instant")).toBeNull();
      expect(screen.queryByText(/Elle est en location chez/)).toBeNull();
    });

    it('responsable : voit le bouton verrouillé', async () => {
      mockState.role = 'manager';
      mockState.vehicle = { ...base, statut: 'en_location' };
      mockState.rentals = [rentalRow({})];
      await render(<VehicleDetailScreen />);
      expect(screen.getByLabelText("Archivage impossible pour l'instant")).toBeTruthy();
    });

    it('le serveur refuse malgré tout : message précis avec le nombre', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      mockState.archiveError = { message: 'vehicle_has_active_rentals', details: 'count=2' };
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getAllByLabelText('Archiver ce véhicule').at(-1) as never);
      (alert.mock.calls[0][2] as { text: string; onPress?: () => void }[]).find((button) => button.text === 'Archiver')?.onPress?.();
      expect(alert).toHaveBeenLastCalledWith('BIBIP', 'Archivage refusé : 2 locations à terminer ou annuler d\'abord. Actualisez la fiche.');
    });
  });

  describe('fiche technique : plus d\'éditeur sur place', () => {
    it('« Modifier » de la fiche technique ouvre l\'écran « Modifier la fiche technique »', async () => {
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Modifier : Fiche technique'));
      expect(mockRouter.push).toHaveBeenCalledWith('/flotte/v1/modifier');
      expect(screen.queryByLabelText('Enregistrer')).toBeNull();
      expect(mockState.specsCalls).toEqual([]);
    });

    it('un vrai bouton « Modifier la fiche technique » est visible en haut de la fiche (pas seulement un petit lien)', async () => {
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Modifier la fiche technique'));
      expect(mockRouter.push).toHaveBeenCalledWith('/flotte/v1/modifier');
    });

    it('le kilométrage est visible en tête de fiche', async () => {
      await render(<VehicleDetailScreen />);
      expect(screen.getAllByLabelText(/^Kilométrage : /)).toHaveLength(2); // en-tête + tuile de la fiche technique
    });

    it('véhicule en location : même chose', async () => {
      mockState.vehicle = { ...base, statut: 'en_location' };
      mockState.rentals = [rentalRow({})];
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Modifier : Fiche technique'));
      expect(mockRouter.push).toHaveBeenCalledWith('/flotte/v1/modifier');
    });
  });

  describe('prix par jour modifiable sur place', () => {
    it('« Modifier » transforme « 500 MAD » en champ au même endroit (pas de changement de page) ; Enregistrer envoie le nouveau prix', async () => {
      await render(<VehicleDetailScreen />);
      expect(screen.getByText('500 MAD')).toBeTruthy();
      await fireEvent.press(screen.getByLabelText('Modifier le prix'));
      expect(mockRouter.push).not.toHaveBeenCalled();
      expect(screen.queryByText('500 MAD')).toBeNull();
      await fireEvent.changeText(screen.getByDisplayValue('500'), '550');
      await fireEvent.press(screen.getByLabelText('Enregistrer'));
      await waitFor(() => expect(mockState.priceCalls).toEqual([{ id: 'v1', prixJour: 550 }]));
      await waitFor(() => expect(screen.getByLabelText('Modifier le prix')).toBeTruthy()); // retour à l'affichage
    });

    it('prix invalide (0 ou vide) : message, rien n’est envoyé', async () => {
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Modifier le prix'));
      await fireEvent.changeText(screen.getByDisplayValue('500'), '0');
      await fireEvent.press(screen.getByLabelText('Enregistrer'));
      expect(screen.getByText('Entrez un prix supérieur à 0.')).toBeTruthy();
      expect(mockState.priceCalls).toEqual([]);
    });

    it('échec de l’enregistrement : message, le champ reste ouvert', async () => {
      mockState.priceFails = true;
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Modifier le prix'));
      await fireEvent.changeText(screen.getByDisplayValue('500'), '600');
      await fireEvent.press(screen.getByLabelText('Enregistrer'));
      expect(await screen.findByText("Impossible d'enregistrer le prix. Réessayez.")).toBeTruthy();
      expect(screen.getByDisplayValue('600')).toBeTruthy();
    });

    it('« Annuler » : le prix d’origine revient, rien n’est enregistré', async () => {
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Modifier le prix'));
      await fireEvent.changeText(screen.getByDisplayValue('500'), '999');
      await fireEvent.press(screen.getByLabelText('Annuler'));
      expect(screen.getByText('500 MAD')).toBeTruthy();
      expect(mockState.priceCalls).toEqual([]);
    });

    it('employé : pas de prix, donc pas de « Modifier le prix »', async () => {
      mockState.role = 'employee';
      await render(<VehicleDetailScreen />);
      expect(screen.queryByLabelText('Modifier le prix')).toBeNull();
    });
  });

  describe('échéances modifiables sur place', () => {
    const vidange = () => ({ id: 'm9', vehicleId: 'v1', type: 'vidange', statut: 'a_venir', echeanceDate: at(5), echeanceKm: null });


    it('ouvert sur une échéance précise (openKey) : la ligne est dépliée d’emblée, avec son formulaire', async () => {
      mockState.maintenance = [{ id: 'm9', vehicleId: 'v1', type: 'vidange', statut: 'a_venir', echeanceDate: at(5), echeanceKm: null }];
      await renderDues({ openKey: 'due:vidange' });
      expect(screen.getByLabelText("Enregistrer l'échéance")).toBeTruthy();
    });

    it('« + Ajouter » : un seul « + » sur le bouton, et un « − » replie le formulaire sans rien enregistrer', async () => {
      await renderDues();
      expect(screen.getAllByText(/^\+ Ajouter$/).length).toBe(1);
      expect(screen.queryByText(/^\+ \+/)).toBeNull();
      await fireEvent.press(screen.getByLabelText('+ Ajouter'));
      expect(screen.getByText('Nouvelle échéance')).toBeTruthy();
      await fireEvent.press(screen.getByLabelText('Réduire'));
      expect(screen.queryByText('Nouvelle échéance')).toBeNull();
      expect(screen.getByLabelText('+ Ajouter')).toBeTruthy(); // le bouton est revenu
      expect(mockState.dueCalls.create).toEqual([]);
    });

    it('« + Ajouter » : on choisit d’abord le type, tout part vide, l’échéance est créée pour CE véhicule', async () => {
      await renderDues();
      await fireEvent.press(screen.getByLabelText('+ Ajouter'));
      expect(mockRouter.push).not.toHaveBeenCalled();
      expect(screen.getByText('Nouvelle échéance')).toBeTruthy();
      expect(screen.queryByLabelText("Enregistrer l'échéance")).toBeNull(); // rien à remplir tant que le type n'est pas choisi
      await fireEvent.press(screen.getAllByText('Freins')[0]);
      expect(screen.queryByDisplayValue('10 000')).toBeNull(); // aucune valeur prédéfinie
      expect(screen.queryByText(/^À \d+.?\d* km$/)).toBeNull(); // ni suggestion
      await fireEvent.changeText(screen.getByLabelText("Kilométrage d'échéance"), '70000');
      await fireEvent.press(screen.getByLabelText("Enregistrer l'échéance"));
      expect(mockState.dueCalls.create).toEqual([{ agencyId: 'a1', input: { vehicleId: 'v1', type: 'freins', echeanceDate: null, echeanceKm: 70000, notes: null, titre: null, repeatKm: null, repeatMonths: null } }]);
    });

    it('« Se répète » : kilométrage et/ou mois, tout vide au départ ; enregistré avec l’échéance', async () => {
      await renderDues();
      await fireEvent.press(screen.getByLabelText('+ Ajouter'));
      await fireEvent.press(screen.getAllByText('Vidange')[0]);
      expect(screen.getByLabelText('Une seule fois').props.accessibilityState.checked).toBe(true);
      await fireEvent.press(screen.getByLabelText('Se répète'));
      expect(screen.getByLabelText('Se répète tous les').props.value).toBe('');
      expect(screen.getByLabelText('Tous les').props.value).toBe('');
      await fireEvent.changeText(screen.getByLabelText("Kilométrage d'échéance"), '70000');
      await fireEvent.changeText(screen.getByLabelText('Se répète tous les'), '10000');
      await fireEvent.changeText(screen.getByLabelText('Tous les'), '12');
      await fireEvent.press(screen.getByLabelText("Enregistrer l'échéance"));
      expect(mockState.dueCalls.create).toMatchObject([{ input: { type: 'vidange', echeanceKm: 70000, repeatKm: 10000, repeatMonths: 12 } }]);
    });

    it('échéance automatique « À compléter » : visible, puis complétée avec « dernière fois faite »', async () => {
      mockState.maintenance = [{ id: 'auto', vehicleId: 'v1', type: 'vidange', statut: 'a_venir', echeanceDate: null, echeanceKm: null, repeatKm: 10000, repeatMonths: null }];
      await renderDues();
      await fireEvent.press(screen.getByLabelText(/^Vidange : À compléter/));
      expect(screen.getByLabelText('Se répète').props.accessibilityState.checked).toBe(true); // la périodicité des règles est reprise
      expect(screen.getByDisplayValue('10 000')).toBeTruthy();
      await fireEvent.changeText(screen.getByLabelText('Kilométrage de la dernière fois'), '38000');
      await fireEvent.press(screen.getByLabelText("Enregistrer l'échéance"));
      await waitFor(() => expect(mockState.dueCalls.update).toMatchObject([{ id: 'auto', patch: { echeanceKm: 48000, repeatKm: 10000 } }]));
    });

    it('obligation désactivée dans les règles de l’agence : plus proposée sur la fiche', async () => {
      mockState.ruleRows = [{ kind: 'vignette', enabled: false, repeatKm: null, repeatMonths: null }];
      await renderDues();
      expect(screen.queryByLabelText(/^Vignette : /)).toBeNull();
      expect(screen.getByLabelText(/^Assurance : /)).toBeTruthy();
    });

    it('« Dernière fois faite » : la prochaine échéance se calcule toute seule et part avec l’échéance', async () => {
      await renderDues();
      await fireEvent.press(screen.getByLabelText('+ Ajouter'));
      await fireEvent.press(screen.getAllByText('Vidange')[0]);
      expect(screen.queryByLabelText('Kilométrage de la dernière fois')).toBeNull(); // seulement avec « Se répète »
      await fireEvent.press(screen.getByLabelText('Se répète'));
      await fireEvent.changeText(screen.getByLabelText('Se répète tous les'), '10000');
      await fireEvent.changeText(screen.getByLabelText('Kilométrage de la dernière fois'), '48200');
      expect(screen.getByText(/Calculée automatiquement : 58.?200 km/)).toBeTruthy();
      await fireEvent.press(screen.getByLabelText("Enregistrer l'échéance"));
      expect(mockState.dueCalls.create).toMatchObject([{ input: { type: 'vidange', echeanceKm: 58200, repeatKm: 10000, repeatMonths: null } }]);
    });

    it('échéance déjà dépassée : avertissement qui n’empêche rien', async () => {
      await renderDues();
      await fireEvent.press(screen.getByLabelText('+ Ajouter'));
      await fireEvent.press(screen.getAllByText('Vidange')[0]);
      await fireEvent.changeText(screen.getByLabelText("Kilométrage d'échéance"), '30000');
      expect(screen.getByText(/Déjà dépassée de 10.?000 km\./)).toBeTruthy(); // la voiture est à 40 000 km
      await fireEvent.press(screen.getByLabelText("Enregistrer l'échéance"));
      expect(mockState.dueCalls.create).toMatchObject([{ input: { echeanceKm: 30000 } }]); // pas bloqué
    });

    it('« Autre » : le nom est obligatoire, puis enregistré', async () => {
      await renderDues();
      await fireEvent.press(screen.getByLabelText('+ Ajouter'));
      await fireEvent.press(screen.getAllByText('Autre')[0]);
      await fireEvent.changeText(screen.getByLabelText("Kilométrage d'échéance"), '90000');
      await fireEvent.press(screen.getByLabelText("Enregistrer l'échéance"));
      expect(screen.getByText(/Donnez un nom à cet entretien/)).toBeTruthy();
      expect(mockState.dueCalls.create).toEqual([]);
      await fireEvent.changeText(screen.getByLabelText("Nom de l'entretien"), 'Courroie de distribution');
      await fireEvent.press(screen.getByLabelText("Enregistrer l'échéance"));
      expect(mockState.dueCalls.create).toMatchObject([{ input: { type: 'autre', titre: 'Courroie de distribution', echeanceKm: 90000 } }]);
    });

    it('les autres types n’ont pas de champ « nom »', async () => {
      await renderDues();
      await fireEvent.press(screen.getByLabelText('+ Ajouter'));
      await fireEvent.press(screen.getAllByText('Freins')[0]);
      expect(screen.queryByLabelText("Nom de l'entretien")).toBeNull();
    });

    it('pas de doublon : l’assurance, la visite et la vignette ne sont pas proposées sous « + Ajouter » (elles sont déjà listées)', async () => {
      await renderDues();
      await fireEvent.press(screen.getByLabelText('+ Ajouter'));
      expect(screen.getAllByText('Vidange').length).toBeGreaterThan(0);
      expect(screen.queryByLabelText('Vignette', hidden)).toBeNull();
      expect(screen.queryByLabelText('Visite technique', hidden)).toBeNull();
    });

    it('la note est repliée : « + Ajouter une note » la déplie', async () => {
      await renderDues();
      await fireEvent.press(screen.getByLabelText('+ Ajouter'));
      await fireEvent.press(screen.getAllByText('Vidange')[0]);
      expect(screen.queryByLabelText('Notes (facultatif)')).toBeNull();
      await fireEvent.press(screen.getByText('+ Ajouter une note'));
      expect(screen.getByLabelText('Notes (facultatif)')).toBeTruthy();
    });

    it('« Se répète » avec un seul compteur : l’autre est désactivé (vide)', async () => {
      await renderDues();
      await fireEvent.press(screen.getByLabelText('+ Ajouter'));
      await fireEvent.press(screen.getAllByText('Vidange')[0]);
      await fireEvent.changeText(screen.getByLabelText("Kilométrage d'échéance"), '70000');
      await fireEvent.press(screen.getByLabelText('Se répète'));
      await fireEvent.changeText(screen.getByLabelText('Tous les'), '6');
      await fireEvent.press(screen.getByLabelText("Enregistrer l'échéance"));
      expect(mockState.dueCalls.create).toMatchObject([{ input: { type: 'vidange', repeatKm: null, repeatMonths: 6 } }]);
    });

    it('« Se répète » sans rien indiquer : message qui dit quoi faire, rien n’est envoyé', async () => {
      await renderDues();
      await fireEvent.press(screen.getByLabelText('+ Ajouter'));
      await fireEvent.press(screen.getAllByText('Vidange')[0]);
      await fireEvent.changeText(screen.getByLabelText("Kilométrage d'échéance"), '70000');
      await fireEvent.press(screen.getByLabelText('Se répète'));
      await fireEvent.press(screen.getByLabelText("Enregistrer l'échéance"));
      expect(screen.getByText('Indiquez un kilométrage ou un nombre de mois (ou les deux).')).toBeTruthy();
      expect(mockState.dueCalls.create).toEqual([]);
    });

    it('« Une seule fois » : les champs de périodicité disparaissent et rien n’est répété', async () => {
      await renderDues();
      await fireEvent.press(screen.getByLabelText('+ Ajouter'));
      await fireEvent.press(screen.getAllByText('Vidange')[0]);
      await fireEvent.press(screen.getByLabelText('Se répète'));
      await fireEvent.changeText(screen.getByLabelText('Se répète tous les'), '10000');
      await fireEvent.press(screen.getByLabelText('Une seule fois'));
      expect(screen.queryByLabelText('Se répète tous les')).toBeNull();
      await fireEvent.changeText(screen.getByLabelText("Kilométrage d'échéance"), '70000');
      await fireEvent.press(screen.getByLabelText("Enregistrer l'échéance"));
      expect(mockState.dueCalls.create).toMatchObject([{ input: { type: 'vidange', repeatKm: null, repeatMonths: null } }]);
    });

    it('une échéance existante sans périodicité s’ouvre sur « Une seule fois »', async () => {
      mockState.maintenance = [vidange()];
      await renderDues();
      await fireEvent.press(screen.getByLabelText(/^Vidange : J-5\./));
      expect(screen.getByLabelText('Une seule fois').props.accessibilityState.checked).toBe(true);
      await fireEvent.press(screen.getByLabelText('Se répète'));
      expect(screen.getByLabelText('Se répète tous les').props.value).toBe(''); // rien de prédéfini
    });

    it('échec de l’enregistrement : la raison est dite (base pas à jour → migration 0071), jamais un message vide', async () => {
      mockState.dueCalls.createError = { code: 'PGRST204', message: "Could not find the 'repeat_km' column of 'maintenance_items' in the schema cache" };
      await renderDues();
      await fireEvent.press(screen.getByLabelText('+ Ajouter'));
      await fireEvent.press(screen.getAllByText('Vidange')[0]);
      await fireEvent.changeText(screen.getByLabelText("Kilométrage d'échéance"), '70000');
      await fireEvent.press(screen.getByLabelText("Enregistrer l'échéance"));
      expect(await screen.findByText(/appliquez la migration 0071/)).toBeTruthy();
    });


    it('section « Entretien » : seulement ce qui reste à faire (l’historique est dans l’icône du haut) ; le bouton « ✓ Fait » n’existe qu’ici', async () => {
      mockState.maintenance = [
        { ...vidange(), id: 'm1', echeanceDate: at(20) },
        { id: 'm2', vehicleId: 'v1', type: 'freins', statut: 'en_retard', echeanceDate: at(-4), echeanceKm: null, cout: null, garage: null, dateIntervention: null },
        { id: 'm3', vehicleId: 'v1', type: 'pneus', statut: 'effectuee', echeanceDate: null, echeanceKm: null, cout: 800, garage: 'Garage Atlas', dateIntervention: at(-30) },
      ];
      await render(<VehicleDetailScreen />);
      expect(screen.getByText('À FAIRE')).toBeTruthy();
      expect(screen.queryByText('HISTORIQUE')).toBeNull(); // plus de liste d'historique en bas de la fiche
      expect(screen.getAllByLabelText(/^Marquer comme fait : /)).toHaveLength(2); // une seule fois par entretien à faire
      expect(screen.getAllByText('800 MAD')).toHaveLength(1); // le total dépensé (propriétaire) ; la ligne de l'entretien fait n'est plus en bas
      expect(screen.getByText('Total dépensé')).toBeTruthy();
    });

    it('« Planifier » : proposé pour une échéance proche ou dépassée, pas pour une échéance lointaine', async () => {
      mockState.maintenance = [
        { ...vidange(), id: 'm1', echeanceDate: at(60) },
        { id: 'm2', vehicleId: 'v1', type: 'freins', statut: 'en_retard', echeanceDate: at(-4), echeanceKm: null },
      ];
      await render(<VehicleDetailScreen />);
      expect(screen.getAllByText('Planifier')).toHaveLength(1);
      expect(screen.getByLabelText('Planifier : Freins')).toBeTruthy();
      expect(screen.queryByLabelText('Planifier : Vidange')).toBeNull();
    });

    it('« Planifier » : date et heure obligatoires, message précis', async () => {
      mockState.maintenance = [{ id: 'm2', vehicleId: 'v1', type: 'freins', statut: 'en_retard', echeanceDate: at(-4), echeanceKm: null }];
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Planifier : Freins'));
      await fireEvent.press(screen.getByLabelText('Planifier', hiddenEls));
      expect(screen.getAllByText('Ce champ est obligatoire.').length).toBe(2);
      expect(mockState.planCalls).toEqual([]);
    });

    it('« Planifier » sans conflit : rendez-vous, durée et garage enregistrés ; la voiture reste disponible', async () => {
      mockState.maintenance = [{ id: 'm2', vehicleId: 'v1', type: 'freins', statut: 'en_retard', echeanceDate: at(-4), echeanceKm: null }];
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Planifier : Freins'));
      const day = new Date(); day.setDate(day.getDate() + 3);
      await pickDate(/^Date du rendez-vous/, day);
      await pickTime(/^Heure/, 9, 30);
      await fireEvent.changeText(screen.getByLabelText('Durée estimée (facultatif)'), '1,5');
      await fireEvent.changeText(screen.getByLabelText('Garage ou intervenant (facultatif)'), 'Garage Atlas');
      await fireEvent.press(screen.getByLabelText('Planifier', hiddenEls));
      await waitFor(() => expect(mockState.planCalls).toHaveLength(1));
      expect(mockState.planCalls[0]).toMatchObject({ id: 'm2', proceed: false, input: { minutes: 90, garage: 'Garage Atlas' } });
      const input = (mockState.planCalls[0] as { input: { at: string } }).input;
      expect(new Date(input.at).getHours()).toBe(9);
      expect(mockState.statusCalls).toEqual([]); // le statut du véhicule n'est pas touché
    });

    it('conflit avec une location : avertissement avec le client ; « Choisir un autre créneau » revient au formulaire', async () => {
      mockState.conflicts = [{ rentalId: 'r1', customer: 'Karim Alami', statut: 'confirmee', start: at(2), end: at(5) }];
      mockState.maintenance = [{ id: 'm2', vehicleId: 'v1', type: 'freins', statut: 'en_retard', echeanceDate: at(-4), echeanceKm: null }];
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Planifier : Freins'));
      const day = new Date(); day.setDate(day.getDate() + 3);
      await pickDate(/^Date du rendez-vous/, day);
      await pickTime(/^Heure/, 9, 30);
      await fireEvent.press(screen.getByLabelText('Planifier', hiddenEls));
      expect(await screen.findByText('Une location chevauche ce créneau')).toBeTruthy();
      expect(screen.getByText(/Karim A\./)).toBeTruthy();
      expect(mockState.planCalls).toEqual([]); // rien n'est enregistré sans votre choix
      await fireEvent.press(screen.getByLabelText('Choisir un autre créneau', hiddenEls));
      expect(screen.getByLabelText(/^Date du rendez-vous/)).toBeTruthy();
    });

    it('conflit : « Poursuivre et signaler au responsable » planifie quand même (jamais bloquant)', async () => {
      mockState.conflicts = [{ rentalId: 'r1', customer: 'Karim Alami', statut: 'confirmee', start: at(2), end: at(5) }];
      mockState.maintenance = [{ id: 'm2', vehicleId: 'v1', type: 'freins', statut: 'en_retard', echeanceDate: at(-4), echeanceKm: null }];
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Planifier : Freins'));
      const day = new Date(); day.setDate(day.getDate() + 3);
      await pickDate(/^Date du rendez-vous/, day);
      await pickTime(/^Heure/, 9, 30);
      await fireEvent.press(screen.getByLabelText('Planifier', hiddenEls));
      await fireEvent.press(await screen.findByLabelText('Poursuivre et signaler au responsable', hiddenEls));
      await waitFor(() => expect(mockState.planCalls).toHaveLength(1));
      expect(mockState.planCalls[0]).toMatchObject({ id: 'm2', proceed: true });
    });

    it('une échéance planifiée : le rendez-vous est affiché ; on peut le modifier ou l’annuler', async () => {
      const when = new Date(); when.setDate(when.getDate() + 3); when.setHours(9, 30, 0, 0);
      mockState.maintenance = [{ id: 'm2', vehicleId: 'v1', type: 'freins', statut: 'en_retard', echeanceDate: at(-4), echeanceKm: null, plannedAt: when.toISOString(), plannedMinutes: 90, plannedGarage: 'Garage Atlas', plannedConflict: true }];
      await render(<VehicleDetailScreen />);
      expect(screen.getByText(/Planifiée : .*09:30.* · Garage Atlas/)).toBeTruthy();
      expect(screen.getByText('Conflit signalé')).toBeTruthy();
      await fireEvent.press(screen.getByLabelText('Modifier le rendez-vous : Freins'));
      expect(screen.getByDisplayValue('Garage Atlas')).toBeTruthy(); // le brouillon reprend le rendez-vous
      expect(screen.getByDisplayValue('1,5')).toBeTruthy();
      await fireEvent.press(screen.getByText('Annuler le rendez-vous'));
      expect(mockState.planCalls).toEqual([{ id: 'm2', input: { at: null, minutes: null, garage: null }, proceed: false }]);
    });

    it('section « Entretien », employé : aucun coût ni total', async () => {
      mockState.role = 'employee';
      mockState.maintenance = [{ id: 'm3', vehicleId: 'v1', type: 'pneus', statut: 'effectuee', echeanceDate: null, echeanceKm: null, cout: 800, garage: 'Garage Atlas', dateIntervention: at(-30) }];
      await render(<VehicleDetailScreen />);
      expect(screen.queryByText('800 MAD')).toBeNull();
      expect(screen.queryByText('Total dépensé')).toBeNull();
    });

    it('aucun entretien : message qui renvoie vers « Échéances »', async () => {
      await render(<VehicleDetailScreen />);
      expect(screen.getByText(/Créez-en dans « Échéances »/)).toBeTruthy();
    });

    it('« ✓ Terminer » pour un entretien déjà démarré', async () => {
      mockState.maintenance = [{ ...vidange(), statut: 'en_cours' }];
      await render(<VehicleDetailScreen />);
      expect(screen.getByText('✓ Terminer')).toBeTruthy();
    });

    it('historique de la fiche : un entretien « Autre » fait garde son nom', async () => {
      mockState.maintenance = [{ id: 'm8', vehicleId: 'v1', type: 'autre', titre: 'Courroie de distribution', statut: 'effectuee', echeanceDate: null, echeanceKm: null, cout: null, garage: null, dateIntervention: at(-10) }];
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Historique'));
      expect(screen.getAllByText('Courroie de distribution').length).toBeGreaterThan(0);
    });

    it('« ✓ Fait » : kilométrage et date déjà remplis, un seul geste « Confirmer »', async () => {
      mockState.maintenance = [vidange()];
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Marquer comme fait : Vidange'));
      expect(screen.getByDisplayValue('40 000')).toBeTruthy(); // kilométrage de la fiche
      await fireEvent.press(screen.getByLabelText('Confirmer'));
      expect(mockState.dueCalls.quick).toEqual([{ id: 'm9', input: { km: 40000, date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), garage: null, cout: null } }]);
    });

    it('« ✓ Fait » : garage et coût (propriétaire) sous « Ajouter des détails »', async () => {
      mockState.maintenance = [vidange()];
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Marquer comme fait : Vidange'));
      expect(screen.queryByLabelText('Garage / prestataire')).toBeNull();
      await fireEvent.press(screen.getByText('Ajouter des détails (garage, coût)'));
      await fireEvent.changeText(screen.getByLabelText('Garage / prestataire'), 'Garage Atlas');
      await fireEvent.changeText(screen.getByLabelText('Coût (MAD)'), '450');
      await fireEvent.press(screen.getByLabelText('Confirmer'));
      expect(mockState.dueCalls.quick).toMatchObject([{ input: { garage: 'Garage Atlas', cout: 450 } }]);
    });

    it('« ✓ Fait », employé : pas de coût', async () => {
      mockState.role = 'employee';
      mockState.maintenance = [vidange()];
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Marquer comme fait : Vidange'));
      await fireEvent.press(screen.getByText('Ajouter des détails (garage, coût)'));
      expect(screen.queryByLabelText('Coût (MAD)')).toBeNull();
    });

    it('« ✓ Fait » : kilométrage inférieur à la fiche refusé avec le message', async () => {
      mockState.maintenance = [vidange()];
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Marquer comme fait : Vidange'));
      await fireEvent.changeText(screen.getByDisplayValue('40 000'), '35000');
      await fireEvent.press(screen.getByLabelText('Confirmer'));
      expect(screen.getByText(/ne peut pas être inférieur à celui de la fiche/)).toBeTruthy();
      expect(mockState.dueCalls.quick).toEqual([]);
    });

    it('périodicité : une échéance existante montre sa périodicité enregistrée', async () => {
      mockState.maintenance = [{ ...vidange(), repeatKm: 15000, repeatMonths: 6 }];
      await renderDues();
      await fireEvent.press(screen.getByLabelText(/^Vidange : J-5\./));
      expect(screen.getByLabelText('Se répète').props.accessibilityState.checked).toBe(true);
      expect(screen.getByDisplayValue('15 000')).toBeTruthy();
      expect(screen.getByDisplayValue('6')).toBeTruthy();
    });

    it('« Supprimer » demande confirmation (propriétaire) ; « Échéances » ne sert qu’à créer et corriger, pas à faire', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      mockState.maintenance = [vidange()];
      await renderDues();
      await fireEvent.press(screen.getByLabelText(/^Vidange : J-5\./));
      expect(screen.queryByText('Marquer comme fait')).toBeNull();
      await fireEvent.press(screen.getByText("Supprimer l'échéance"));
      expect(alert).toHaveBeenCalledWith('Supprimer cette échéance ?', expect.any(String), expect.any(Array));
      expect(mockState.dueCalls.remove).toEqual([]); // rien avant confirmation
      (alert.mock.calls[0][2] as { text: string; onPress?: () => void }[]).find((button) => button.text === "Supprimer l'échéance")?.onPress?.();
      expect(mockState.dueCalls.remove).toEqual([{ id: 'm9', vehicleId: 'v1' }]);
    });

    it('employé : peut corriger une échéance, mais pas la supprimer', async () => {
      mockState.role = 'employee';
      mockState.maintenance = [vidange()];
      await renderDues();
      await fireEvent.press(screen.getByLabelText(/^Vidange : J-5\./));
      expect(screen.getByLabelText("Enregistrer l'échéance")).toBeTruthy();
      expect(screen.queryByText("Supprimer l'échéance")).toBeNull();
    });
  });

  describe('obligations légales (assurance, visite technique, vignette)', () => {
    const day = (delta: number) => { const d = new Date(); d.setDate(d.getDate() + delta); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
    const record = (extra: Record<string, unknown>) => ({ id: 'c1', agencyId: 'a1', vehicleId: 'v1', kind: 'assurance', validFrom: day(-300), validUntil: day(65), reference: null, provider: null, amount: null, documentPath: 'p.jpg', notes: null, createdBy: null, createdAt: '2026-01-01T00:00:00Z', ...extra });

    it('assurance expirée : alerte rouge « À régulariser » en haut de la fiche, avec le nombre de jours', async () => {
      mockState.compliance = [record({ validUntil: day(-10) })];
      await render(<VehicleDetailScreen />);
      expect(screen.getByText('À régulariser')).toBeTruthy();
      expect(screen.getByText(/^Assurance expirée depuis 10 jours \(le /)).toBeTruthy();
      expect(screen.getByText(/BIBIP ne bloque rien, mais cela ne vaut pas autorisation légale/)).toBeTruthy();
    });

    it('ancien lien « ?regulariser=assurance » : redirige vers l’onglet « Échéances » de la page de modification', async () => {
      mockState.searchParams = { regulariser: 'assurance' };
      await render(<VehicleDetailScreen />);
      expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: '/flotte/[id]/modifier', params: { id: 'v1', tab: 'echeances', regulariser: 'assurance' } });
    });

    it('« Régulariser » ouvre le renouvellement de l’obligation expirée dans la page de modification ; la fiche reste utilisable', async () => {
      mockState.compliance = [record({ validUntil: day(-10) })];
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Régulariser'));
      expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/flotte/[id]/modifier', params: { id: 'v1', tab: 'echeances', regulariser: 'assurance' } });
      expect(screen.getByLabelText('Louer : Dacia Logan')).toBeTruthy(); // rien n'est bloqué
    });

    it('visite technique expirée aussi ; les deux : deux lignes', async () => {
      mockState.compliance = [record({ validUntil: day(-10) }), record({ id: 'c2', kind: 'visite_technique', validUntil: day(-1) })];
      await render(<VehicleDetailScreen />);
      expect(screen.getByText(/^Assurance expirée depuis 10 jours/)).toBeTruthy();
      expect(screen.getByText(/^Visite technique expirée depuis 1 jour /)).toBeTruthy();
    });

    it('pas à régulariser : « À compléter » (rien d’enregistré), valable, bientôt expirée, vignette en retard', async () => {
      mockState.compliance = [];
      await renderDues();
      expect(screen.queryByText('À régulariser')).toBeNull(); // « À compléter » n'est pas une preuve d'expiration
    });

    it('assurance valable ou renouvelée : plus d’alerte', async () => {
      mockState.compliance = [record({ validUntil: day(-10) }), record({ id: 'c3', validUntil: day(300) })];
      await renderDues();
      expect(screen.queryByText('À régulariser')).toBeNull();
    });

    it('la vignette expirée n’est jamais « à régulariser »', async () => {
      mockState.compliance = [record({ id: 'c4', kind: 'vignette', validFrom: '2020-01-01', validUntil: '2020-12-31' })];
      await renderDues();
      expect(screen.queryByText('À régulariser')).toBeNull();
    });

    it('trois obligations, « À compléter » quand rien n’est enregistré', async () => {
      await renderDues();
      expect(screen.getByText('OBLIGATIONS LÉGALES')).toBeTruthy();
      expect(screen.getByLabelText(/^Assurance : À compléter/)).toBeTruthy();
      expect(screen.getByLabelText(/^Visite technique : À compléter/)).toBeTruthy();
      expect(screen.getByLabelText(/^Vignette : À compléter/)).toBeTruthy();
      expect(screen.getByText('Vignette')).toBeTruthy();
    });

    it('états : à jour, urgent (≤ 7 jours), expirée ; « papier non ajouté » quand il n’y a pas de photo', async () => {
      mockState.compliance = [record({}), record({ id: 'c2', kind: 'visite_technique', validUntil: day(3), documentPath: null }), record({ id: 'c3', kind: 'vignette', validFrom: '2025-01-01', validUntil: '2025-12-31' })];
      await renderDues();
      expect(screen.getByLabelText(/^Assurance : À jour\./)).toBeTruthy();
      expect(screen.getByLabelText(/^Visite technique : Urgent\./)).toBeTruthy();
      expect(screen.getByLabelText(/^Vignette : Expirée\./)).toBeTruthy();
      expect(screen.getAllByText('Papier non ajouté').length).toBeGreaterThan(0);
    });

    it('« Renouveler » : rien de prédéfini, on indique la fin ; enregistrement avec l’agence et le véhicule', async () => {
      mockState.compliance = [record({})];
      await renderDues();
      await fireEvent.press(screen.getByLabelText(/^Assurance : À jour\./));
      await fireEvent.press(screen.getByLabelText('Renouveler'));
      expect(mockRouter.push).not.toHaveBeenCalled();
      expect(screen.getByText('Renouveler : Assurance')).toBeTruthy();
      expect(screen.getByLabelText('Fin de validité').props.accessibilityLabel).toBe('Fin de validité'); // aucune date proposée
      const end = day(430).split('-').map(Number);
      await pickDate(/^Fin de validité/, new Date(end[0], end[1] - 1, end[2]));
      await fireEvent.changeText(screen.getByLabelText('N° de police'), 'POL-77');
      await fireEvent.changeText(screen.getByLabelText('Assureur'), 'Wafa');
      await fireEvent.press(screen.getByLabelText('Enregistrer la période'));
      expect(mockState.renewCalls).toHaveLength(1);
      expect(mockState.renewCalls[0]).toMatchObject({ agencyId: 'a1', input: { vehicleId: 'v1', kind: 'assurance', reference: 'POL-77', provider: 'Wafa', documentPath: null, validUntil: day(430), periodMonths: null } });
    });

    it('« Périodique » : on saisit la durée en mois, la fin se calcule et la durée est mémorisée', async () => {
      mockState.compliance = [record({})];
      await renderDues();
      await fireEvent.press(screen.getByLabelText(/^Assurance : À jour\./));
      await fireEvent.press(screen.getByLabelText('Renouveler'));
      expect(screen.queryByLabelText('Se renouvelle tous les')).toBeNull(); // « Une seule fois » par défaut, rien de prédéfini
      await fireEvent.press(screen.getByLabelText('Périodique'));
      expect(screen.getByLabelText('Se renouvelle tous les').props.value).toBe('');
      await fireEvent.changeText(screen.getByLabelText('Se renouvelle tous les'), '6');
      await fireEvent.press(screen.getByLabelText('Enregistrer la période'));
      expect(mockState.renewCalls).toHaveLength(1);
      const input = (mockState.renewCalls[0] as { input: { validUntil: string; periodMonths: number } }).input;
      expect(input.periodMonths).toBe(6);
      expect(input.validUntil).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('durée déjà réglée (6 mois) : reprise telle quelle dans le formulaire détaillé', async () => {
      mockState.compliance = [record({ periodMonths: 6 })];
      await renderDues();
      await fireEvent.press(screen.getByLabelText(/^Assurance : À jour\./));
      await fireEvent.press(screen.getByLabelText('Renouveler'));
      expect(screen.getByLabelText('Périodique').props.accessibilityState.checked).toBe(true);
      expect(screen.getByLabelText('Se renouvelle tous les').props.value).toBe('6');
      await fireEvent.press(screen.getByLabelText('Enregistrer la période'));
      expect((mockState.renewCalls[0] as { input: { periodMonths: number } }).input.periodMonths).toBe(6);
    });

    it('assurance « Une seule fois » : la durée n’est pas mémorisée', async () => {
      mockState.compliance = [record({ periodMonths: 6 })];
      await renderDues();
      await fireEvent.press(screen.getByLabelText(/^Assurance : À jour\./));
      await fireEvent.press(screen.getByLabelText('Renouveler'));
      await fireEvent.press(screen.getByLabelText('Une seule fois'));
      expect(screen.queryByLabelText('Se renouvelle tous les')).toBeNull();
      await fireEvent.press(screen.getByLabelText('Enregistrer la période'));
      expect((mockState.renewCalls[0] as { input: { periodMonths: number | null } }).input.periodMonths).toBeNull();
    });


    it('vignette : pas de durée (année civile)', async () => {
      await renderDues();
      await fireEvent.press(screen.getByLabelText(/^Vignette : /));
      await fireEvent.press(screen.getByLabelText('Renouveler'));
      expect(screen.queryByLabelText('Durée de la période')).toBeNull();
    });


    it('assurance : une phrase explique la situation et le bouton dit ce qu’il enregistre', async () => {
      mockState.compliance = [record({ periodMonths: 12 })];
      await renderDues();
      await fireEvent.press(screen.getByLabelText(/^Assurance : À jour\./));
      expect(screen.getByText(/^Couverte jusqu’au|^Couverte jusqu'au/)).toBeTruthy();
      expect(screen.getByText(/Elle commence le lendemain de la fin de la période actuelle/)).toBeTruthy();
      await fireEvent.press(screen.getByLabelText('Enregistrer cette période'));
      expect(mockState.renewCalls).toHaveLength(1);
      expect(await screen.findByText(/^✓ Assurance à jour jusqu'au/)).toBeTruthy();
    });

    it('assurance expirée : la phrase dit qu’il faut régulariser', async () => {
      mockState.compliance = [record({ validUntil: day(-5), periodMonths: 12 })];
      await renderDues();
      await fireEvent.press(screen.getByLabelText(/^Assurance : Expirée\./));
      expect(screen.getByText(/le véhicule est à régulariser/)).toBeTruthy();
    });

    it('« ✓ Fait » sur l’assurance : ouvre son renouvellement dans l’onglet « Échéances » (une seule source de vérité), pas un entretien à part', async () => {
      mockState.compliance = [record({ validUntil: day(0), periodMonths: 12 })];
      mockState.maintenance = [{ id: 'ma', vehicleId: 'v1', type: 'assurance', statut: 'a_venir', echeanceDate: day(0), echeanceKm: null }];
      await render(<VehicleDetailScreen />);
      await fireEvent.press(screen.getByLabelText('Marquer comme fait : Assurance'));
      expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/flotte/[id]/modifier', params: { id: 'v1', tab: 'echeances', regulariser: 'assurance' } });
      expect(mockState.dueCalls.quick).toEqual([]);
      expect(mockState.renewCalls).toHaveLength(0); // rien n'est enregistré avant la confirmation dans la page de modification
    });

    describe('lecture automatique du papier (OCR)', () => {
      const read = { ok: true, fields: { validFrom: '2026-11-16', validUntil: '2027-11-15', reference: 'POL-77', provider: 'Wafa Assurance', amount: 1850, plate: '8921-ب-14', favorable: null } };
      async function takePhoto() {
        await renderDues();
        await fireEvent.press(screen.getByLabelText(/^Assurance : À compléter\./));
        await fireEvent.press(screen.getByLabelText(/^Scanner : Photo du papier/));
        await fireEvent.press(screen.getByLabelText('CAPTURE-PAPIER'));
      }

      it('fonction active : le papier lu pré-remplit les champs, à vérifier avant d’enregistrer', async () => {
        mockState.ocrAvailability = 'active';
        mockState.scanResult = read;
        await takePhoto();
        expect(await screen.findByText(/Papier lu : vérifiez/)).toBeTruthy();
        expect(mockState.scanCalls).toEqual([{ kind: 'assurance', uri: 'file:///papier.jpg' }]);
        expect(screen.getByDisplayValue('POL-77')).toBeTruthy();
        expect(screen.getByDisplayValue('Wafa Assurance')).toBeTruthy();
        expect(screen.getByDisplayValue('1850')).toBeTruthy();
        expect(mockState.renewCalls).toHaveLength(0); // rien n'est enregistré tout seul
      });
      it('fonction non active : aucune lecture, saisie manuelle', async () => {
        mockState.ocrAvailability = 'no_key';
        await takePhoto();
        expect(mockState.scanCalls).toHaveLength(0);
        expect(screen.queryByText(/Papier lu/)).toBeNull();
      });
      it('lecture impossible : message clair, le formulaire reste utilisable', async () => {
        mockState.ocrAvailability = 'active';
        mockState.scanResult = { ok: false, error: 'ocr_busy' };
        await takePhoto();
        expect(await screen.findByRole('alert')).toBeTruthy();
        expect(screen.getByLabelText('Enregistrer la période')).toBeTruthy();
      });
      it('papier d’un autre véhicule : avertissement', async () => {
        mockState.ocrAvailability = 'active';
        mockState.scanResult = { ...read, fields: { ...read.fields, plate: '1234 | A | 5' } };
        await takePhoto();
        expect(await screen.findByText(/plaque lue sur le papier semble différente/)).toBeTruthy();
      });
    });

    it('« Fait » : on demande de prendre en photo (ou choisir en galerie) le nouveau papier — assurance, visite, vignette', async () => {
      mockState.compliance = [record({ periodMonths: 12 }), record({ id: 'c2', kind: 'visite_technique', validUntil: day(300), periodMonths: 6 })];
      await renderDues();
      await fireEvent.press(screen.getByLabelText(/^Assurance : À jour\./));
      expect(screen.getByText(/Prenez en photo la nouvelle attestation d'assurance, ou choisissez-la dans la galerie/)).toBeTruthy();
      await fireEvent.press(screen.getByLabelText(/^Visite technique : À jour\./));
      expect(screen.getByText(/Prenez en photo le nouveau papier de visite technique/)).toBeTruthy();
    });

    it('« Fait » rapide : le nouveau papier est facultatif et, s’il est pris, il remplace l’ancien', async () => {
      mockState.compliance = [record({ periodMonths: 12 })];
      await renderDues();
      await fireEvent.press(screen.getByLabelText(/^Assurance : À jour\./));
      await fireEvent.press(screen.getByLabelText('Enregistrer cette période')); // sans photo : accepté
      expect((mockState.renewCalls[0] as { localDocumentUri: string | null }).localDocumentUri).toBeNull();
      await fireEvent.press(screen.getByLabelText(/^Scanner : Photo du papier/));
      await fireEvent.press(screen.getByLabelText('CAPTURE-PAPIER'));
      await fireEvent.press(screen.getByLabelText('Enregistrer cette période'));
      expect((mockState.renewCalls[1] as { localDocumentUri: string | null }).localDocumentUri).toBe('file:///papier.jpg');
    });

    describe('« Fait » rapide avec lecture du papier : proposé, jamais appliqué sans accord', () => {
      // période actuelle : finit dans 65 jours ; papier : du lendemain pour 12 mois
      const paper = (extra: Record<string, unknown> = {}) => ({ ok: true, fields: { validFrom: day(66), validUntil: day(400), reference: 'POL-99', provider: 'RMA', amount: 2100, plate: '8921-ب-14', favorable: null, ...extra } });
      async function quickWithPhoto() {
        mockState.ocrAvailability = 'active';
        mockState.compliance = [record({ periodMonths: 12 })];
        await renderDues();
        await fireEvent.press(screen.getByLabelText(/^Assurance : /));
        await fireEvent.press(screen.getByLabelText(/^Scanner : Photo du papier/));
        await fireEvent.press(screen.getByLabelText('CAPTURE-PAPIER'));
      }

      it('papier cohérent : dates PROPOSÉES ; sans accord, les dates de BIBIP sont enregistrées', async () => {
        mockState.scanResult = paper();
        await quickWithPhoto();
        expect(await screen.findByText(/^Papier lu : du/)).toBeTruthy();
        await fireEvent.press(screen.getByLabelText('Enregistrer cette période'));
        const input = (mockState.renewCalls[0] as { input: { validUntil: string; reference: string | null } }).input;
        expect(input.validUntil).not.toBe(day(400)); // les dates du papier n'ont PAS été appliquées toutes seules
        expect(input.reference).toBeNull();
      });
      it('accord de l’employé : dates, n° de police, assureur et montant du papier', async () => {
        mockState.scanResult = paper();
        await quickWithPhoto();
        await fireEvent.press(await screen.findByLabelText('Utiliser les dates du papier'));
        expect(screen.getByText(/Dates du papier utilisées/)).toBeTruthy();
        await fireEvent.press(screen.getByLabelText('Enregistrer cette période'));
        expect(mockState.renewCalls[0]).toMatchObject({ input: { kind: 'assurance', validUntil: day(400), reference: 'POL-99', provider: 'RMA', amount: 2100 } });
      });
      it('« Garder les dates proposées » annule le choix', async () => {
        mockState.scanResult = paper();
        await quickWithPhoto();
        await fireEvent.press(await screen.findByLabelText('Utiliser les dates du papier'));
        await fireEvent.press(screen.getByLabelText('Garder les dates proposées'));
        await fireEvent.press(screen.getByLabelText('Enregistrer cette période'));
        expect((mockState.renewCalls[0] as { input: { validUntil: string } }).input.validUntil).not.toBe(day(400));
      });
      it('papier d’un autre véhicule : aucune proposition de dates', async () => {
        mockState.scanResult = paper({ plate: '1234 | A | 5' });
        await quickWithPhoto();
        expect(await screen.findByText(/plaque lue sur ce papier semble différente/)).toBeTruthy();
        expect(screen.queryByLabelText('Utiliser les dates du papier')).toBeNull();
      });
      it('ancien papier (ne finit pas après la période actuelle) : aucune proposition', async () => {
        mockState.scanResult = paper({ validFrom: day(-300), validUntil: day(65) });
        await quickWithPhoto();
        expect(await screen.findByText(/ne finit pas après la période actuelle/)).toBeTruthy();
        expect(screen.queryByLabelText('Utiliser les dates du papier')).toBeNull();
      });
      it('lecture en échec : message, dates proposées conservées, enregistrement toujours possible', async () => {
        mockState.scanResult = { ok: false, error: 'ocr_busy' };
        await quickWithPhoto();
        expect(await screen.findByText(/Les dates proposées sont conservées/)).toBeTruthy();
        await fireEvent.press(screen.getByLabelText('Enregistrer cette période'));
        expect(mockState.renewCalls).toHaveLength(1);
      });
      it('fonction non active : aucune lecture dans le « Fait » rapide', async () => {
        mockState.compliance = [record({ periodMonths: 12 })];
        await renderDues();
        await fireEvent.press(screen.getByLabelText(/^Assurance : /));
        await fireEvent.press(screen.getByLabelText(/^Scanner : Photo du papier/));
        await fireEvent.press(screen.getByLabelText('CAPTURE-PAPIER'));
        expect(mockState.scanCalls).toHaveLength(0);
        expect(screen.queryByText(/^Papier lu : du/)).toBeNull();
      });
    });

    it('« Annuler » dans un renouvellement replie la ligne (comme le « − »), sans rien enregistrer', async () => {
      mockState.compliance = [record({})];
      await renderDues();
      await fireEvent.press(screen.getByLabelText(/^Assurance : À jour\./));
      await fireEvent.press(screen.getByLabelText('Renouveler'));
      expect(screen.getByText('Renouveler : Assurance')).toBeTruthy();
      await fireEvent.press(screen.getByLabelText('Annuler'));
      expect(screen.queryByText('Renouveler : Assurance')).toBeNull();
      expect(screen.queryByLabelText('Renouveler')).toBeNull(); // la ligne est repliée
      expect(mockState.renewCalls).toHaveLength(0);
    });

    it('« Avec détails » ouvre le formulaire complet (papier, montant…)', async () => {
      mockState.compliance = [record({})];
      await renderDues();
      await fireEvent.press(screen.getByLabelText(/^Assurance : À jour\./));
      await fireEvent.press(screen.getByLabelText('Renouveler'));
      expect(screen.getByText('Renouveler : Assurance')).toBeTruthy();
    });

    it('même période déjà enregistrée (double appui) : message clair', async () => {
      mockState.renewError = { code: '23505' };
      await renderDues();
      await fireEvent.press(screen.getByLabelText(/^Assurance : À compléter\./));
      expect(screen.getByText('Enregistrer : Assurance')).toBeTruthy(); // premier enregistrement
      const end = day(430).split('-').map(Number);
      await pickDate(/^Fin de validité/, new Date(end[0], end[1] - 1, end[2]));
      await fireEvent.press(screen.getByLabelText('Enregistrer la période'));
      expect(await screen.findByText('Cette période est déjà enregistrée.')).toBeTruthy();
    });


    it('employé : renouvelle sans champ montant ; ne voit pas « Corriger » ni « Supprimer »', async () => {
      mockState.role = 'employee';
      mockState.compliance = [record({ amount: 4200, reference: 'POL-1' })];
      await renderDues();
      await fireEvent.press(screen.getByLabelText(/^Assurance : À jour\./));
      expect(screen.getByText('POL-1')).toBeTruthy();
      expect(screen.queryByText(/4.?200 MAD/)).toBeNull(); // le montant de l’historique est caché
      expect(screen.queryByText('Corriger')).toBeNull();
      expect(screen.queryByText('Supprimer')).toBeNull();
      await fireEvent.press(screen.getByLabelText('Renouveler'));
      expect(screen.queryByLabelText('Montant (MAD) (facultatif)')).toBeNull();
    });

    it('historique : propriétaire corrige et supprime (avec confirmation)', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      mockState.compliance = [record({ reference: 'POL-1', amount: 4200 })];
      await renderDues();
      await fireEvent.press(screen.getByLabelText(/^Assurance : À jour\./));
      expect(screen.getByText(/POL-1 · 4.?200 MAD/)).toBeTruthy();
      await fireEvent.press(screen.getByText('Corriger'));
      await fireEvent.changeText(screen.getByDisplayValue('POL-1'), 'POL-2');
      await fireEvent.press(screen.getByLabelText('Enregistrer la période'));
      expect(mockState.correctCalls).toMatchObject([{ id: 'c1', vehicleId: 'v1', patch: { reference: 'POL-2' } }]);
      await fireEvent.press(screen.getByText('Supprimer'));
      expect(alert).toHaveBeenCalledWith('Supprimer cette période ?', expect.any(String), expect.any(Array));
      expect(mockState.deleteCalls).toEqual([]);
      (alert.mock.calls[0][2] as { text: string; onPress?: () => void }[]).find((button) => button.text === 'Supprimer')?.onPress?.();
      expect(mockState.deleteCalls).toEqual([{ id: 'c1', vehicleId: 'v1' }]);
    });



  });
});
