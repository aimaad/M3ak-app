/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
import { fireEvent, render, screen } from '@testing-library/react-native';

import fr from '../../../i18n/locales/fr.json';

const mockRouter = { push: jest.fn() };
jest.mock('expo-router', () => ({
  get router() {
    return mockRouter;
  },
}));
// Vrais textes français : on vérifie ce que l'employé lit.
jest.mock('@/i18n/use-language', () => {
  const dict = require('../../../i18n/locales/fr.json');
  const get = (key: string) => key.split('.').reduce((node: unknown, part) => (node as Record<string, unknown> | undefined)?.[part], dict) as string | undefined;
  return { useLanguage: () => ({ language: 'fr', t: (key: string, vars?: Record<string, string>) => (get(key) ?? key).replace(/\{\{(\w+)\}\}/g, (_m: string, name: string) => String(vars?.[name] ?? '')) }) };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
const mockSend = jest.fn();
jest.mock('../proof-api', () => ({ loadProofUrls: jest.fn(async () => ({})), sendProofs: (...args: unknown[]) => mockSend(...args) }));

import { AvailabilityCardView, bookParams } from '../availability-card';
import { ProofCardView } from '../proof-card';
import type { AvailabilityItem, ProofItem } from '../types';

const proof = (over: Partial<ProofItem> = {}): ProofItem => ({
  damageId: 'd1', vehicleId: 'v1', vehicle: 'Dacia Sandero', plate: '5002-B-14', zone: 'portiere_arriere_droit', damageType: 'rayure', severity: 'modere', attribution: 'location',
  customer: 'Client Un', rentalId: 'r1', rentalNumber: 'R-0001',
  before: { at: '2026-09-01T09:00:00.000Z', photos: [{ id: 'p1', angle: 'arriere_droit', serverTime: '2026-09-01T09:01:00.000Z' }] },
  after: { at: '2026-09-06T17:00:00.000Z', photos: [{ id: 'p2', angle: 'arriere_droit', serverTime: '2026-09-06T16:50:00.000Z' }] },
  facts: [{ key: 'before_inspection', ok: true, value: null }, { key: 'after_signed', ok: false, value: null }, { key: 'confirmed', ok: true, value: 'Ahmed Bennani' }],
  retenue: [{ label: 'Rayure portière', amount: 450, adjustedFrom: 600, reason: 'Client a payé une partie', removed: false }],
  settlementId: 's1', reportSealed: true, paidByRenter: false, paidAt: null, repaired: false, repairedAt: null, ...over,
});

beforeEach(() => { mockRouter.push.mockClear(); mockSend.mockReset(); });

describe('carte « preuve »', () => {
  it('montre le responsable, les faits cochés, la retenue avec sa raison et la ligne « preuve sécurisée »', async () => {
    await render(<ProofCardView items={[proof()]} />);
    expect(screen.getByText(/Responsable : Client Un · R-0001/)).toBeTruthy();
    expect(screen.getByLabelText('Inspection avant le dommage')).toBeTruthy();
    expect(screen.getByLabelText('Inspection signée par le client : non')).toBeTruthy();
    expect(screen.getByText(/Confirmé par Ahmed Bennani/)).toBeTruthy();
    expect(screen.getByText(/450/)).toBeTruthy();
    expect(screen.getByText(/Raison : Client a payé une partie/)).toBeTruthy();
    expect(screen.getByText(fr.chatProof.secure)).toBeTruthy();
    expect(screen.getByText('Ouvrir le dossier')).toBeTruthy();
    expect(screen.getByText('Envoyer les preuves au client')).toBeTruthy();
  });
  it('sans droit sur la retenue : aucun montant, seulement la mention', async () => {
    await render(<ProofCardView items={[proof({ retenue: null })]} />);
    expect(screen.getByText(fr.chatProof.retenueHidden)).toBeTruthy();
    expect(screen.queryByText(/450/)).toBeNull();
    expect(screen.queryByText(/600/)).toBeNull();
  });
  it('attribution incertaine : le dit, ne nomme aucun client, ne propose pas l’envoi au client', async () => {
    await render(<ProofCardView items={[proof({ attribution: 'incertaine', customer: null, rentalId: null, rentalNumber: null, settlementId: null, before: null })]} />);
    expect(screen.getByText(/Attribution incertaine/)).toBeTruthy();
    expect(screen.getByText(fr.chatProof.noBefore)).toBeTruthy();
    expect(screen.queryByText('Envoyer les preuves au client')).toBeNull();
    expect(screen.queryByText(/Client Un/)).toBeNull();
  });
  it('dommage de l’agence : l’indique, sans retenue', async () => {
    await render(<ProofCardView items={[proof({ attribution: 'agence', customer: null, rentalId: null, rentalNumber: null, settlementId: null })]} />);
    expect(screen.getByText(/Responsable : l'agence/)).toBeTruthy();
    expect(screen.queryByText(fr.chatProof.retenueTitle)).toBeNull();
    await fireEvent.press(screen.getByText('Ouvrir le dossier'));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/flotte/[id]', params: { id: 'v1' } });
  });
  it('« Ouvrir le dossier » ouvre la location ; « Envoyer les preuves » passe par l’écran de la retenue si le rapport n’existe pas encore', async () => {
    mockSend.mockResolvedValue('needs_report');
    await render(<ProofCardView items={[proof({ reportSealed: false })]} />);
    await fireEvent.press(screen.getByText('Ouvrir le dossier'));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/locations/[id]', params: { id: 'r1' } });
    await fireEvent.press(screen.getByText('Envoyer les preuves au client'));
    await screen.findByText('Envoyer les preuves au client');
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/retour/[id]/retenue', params: { id: 'r1' } });
  });
});

describe('carte « preuve » : payé / réparé', () => {
  it('dit payé ou non payé par le locataire, et réparé ou non', async () => {
    await render(<ProofCardView items={[proof()]} />);
    expect(screen.getByText('Non payé par le locataire')).toBeTruthy();
    expect(screen.getByText('Pas encore réparé')).toBeTruthy();
    await render(<ProofCardView items={[proof({ damageId: 'd2', paidByRenter: true, repaired: true })]} />);
    expect(screen.getByText('Payé par le locataire')).toBeTruthy();
    expect(screen.getByText('Réparé')).toBeTruthy();
  });

  it('jamais « non payé » quand il n\'y a pas de locataire à facturer', async () => {
    await render(<ProofCardView items={[proof({ attribution: 'agence', customer: null, rentalId: null, rentalNumber: null })]} />);
    expect(screen.queryByText('Non payé par le locataire')).toBeNull();
    expect(screen.getByText('Pas encore réparé')).toBeTruthy();
  });
});

describe('« C\'est ce dommage ? »', () => {
  it('montre un seul dommage avec Oui / Non, un autre, et renvoie le choix', async () => {
    const onChoose = jest.fn();
    await render(<ProofCardView items={[proof(), proof({ damageId: 'd2' })]} confirm active onChoose={onChoose} />);
    expect(screen.getAllByText('Oui, c\'est celui-là')).toHaveLength(1);
    await fireEvent.press(screen.getByText('Non, un autre'));
    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ damageId: 'd1' }), false);
    await fireEvent.press(screen.getByText('Oui, c\'est celui-là'));
    expect(onChoose).toHaveBeenLastCalledWith(expect.objectContaining({ damageId: 'd1' }), true);
  });

  it('sur une ancienne réponse, la carte reste mais sans boutons', async () => {
    await render(<ProofCardView items={[proof()]} confirm active={false} onChoose={jest.fn()} />);
    expect(screen.queryByText('Non, un autre')).toBeNull();
    expect(screen.getByText(/Dacia Sandero/)).toBeTruthy();
  });
});

describe('carte « disponibilité »', () => {
  const item = (over: Partial<AvailabilityItem> = {}): AvailabilityItem => ({
    vehicleId: 'v1', title: 'Dacia Sandero', plate: '5002-B-14', free: false, periodStart: '2030-06-10T10:00:00.000Z', periodEnd: '2030-06-15T10:00:00.000Z',
    blockers: [{ kind: 'rental', customer: 'Client Deux', rentalId: 'r2', rentalNumber: 'R-2', until: '2030-06-12T16:00:00.000Z', toReassign: false }],
    nextSlot: { start: '2030-06-12T16:00:00.000Z', end: '2030-06-17T16:00:00.000Z' }, accessoryShort: false, accessory: null, ...over,
  });
  it('voiture prise : ce qui bloque, le prochain créneau et un bouton « Réserver ce créneau » prérempli', async () => {
    await render(<AvailabilityCardView items={[item()]} />);
    expect(screen.getByText(/Louée jusqu'au .* · Client Deux/)).toBeTruthy();
    expect(screen.getByText(/Prochain créneau libre/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Réserver ce créneau'));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/locations/nouveau', params: { vehicleId: 'v1', date: bookParams('v1', '2030-06-12T16:00:00.000Z', '2030-06-17T16:00:00.000Z').date, endDate: bookParams('v1', '2030-06-12T16:00:00.000Z', '2030-06-17T16:00:00.000Z').endDate } });
  });
  it('voiture libre : bouton « Réserver » sur la période demandée', async () => {
    await render(<AvailabilityCardView items={[item({ free: true, blockers: [], nextSlot: null })]} />);
    await fireEvent.press(screen.getByText('Réserver'));
    expect(mockRouter.push.mock.calls[0][0].params.vehicleId).toBe('v1');
  });
  it('maintenance, retard et réservation à réaffecter sont dits clairement ; sans créneau : aucun bouton', async () => {
    await render(<AvailabilityCardView items={[item({ blockers: [{ kind: 'late_return', customer: null, rentalId: 'r3', rentalNumber: null, until: null, toReassign: true }, { kind: 'maintenance', customer: null, rentalId: null, rentalNumber: null, until: null, toReassign: false }], nextSlot: null })]} />);
    expect(screen.getByText('En retard : retour attendu')).toBeTruthy();
    expect(screen.getByText('En maintenance')).toBeTruthy();
    expect(screen.getByText('Réservation à réaffecter')).toBeTruthy();
    expect(screen.getByText('Aucun créneau libre proposé')).toBeTruthy();
    expect(screen.queryByText('Réserver ce créneau')).toBeNull();
  });
});
