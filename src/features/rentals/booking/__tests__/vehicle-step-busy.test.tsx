/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
import { fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('@/i18n/use-language', () => {
  const dict = require('../../../../i18n/locales/fr.json');
  const get = (key: string) => key.split('.').reduce((node: unknown, part) => (node as Record<string, unknown> | undefined)?.[part], dict) as string | undefined;
  return { useLanguage: () => ({ language: 'fr', t: (key: string, vars?: Record<string, unknown>) => (get(key) ?? key).replace(/\{\{(\w+)\}\}/g, (_m: string, name: string) => String(vars?.[name] ?? '')) }) };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/features/vehicles/vehicle-image', () => ({ VehicleImage: () => null }));

import type { Vehicle } from '@/features/vehicles/types';

import { VehicleStep } from '../vehicle-step';

const car = (id: string, modele: string): Vehicle => ({ id, marque: 'Dacia', modele, immatriculation: `${id}-A-1`, carburant: 'diesel', transmission: 'manuelle', categorie: 'economique' }) as unknown as Vehicle;

const base = { free: [], selectedId: null, recommendedId: null, recommendationScope: 'all' as const, onSelect: jest.fn(), money: (n: number) => `${n} MAD`, formatDay: (iso: string) => `le ${iso.slice(0, 10)}`, pickedBecameUnavailable: null };

describe('Voiture : voitures déjà prises, repliées en bas', () => {
  it('replié par défaut ; ouvert : la raison avec la date, le retard, la maintenance', async () => {
    await render(
      <VehicleStep {...base} unavailable={[
        { vehicle: car('1', 'Sandero'), reason: { kind: 'booked', freeFrom: '2026-12-12T18:00:00Z' } },
        { vehicle: car('2', 'Clio'), reason: { kind: 'late', expectedSince: '2026-11-30T10:00:00Z' } },
        { vehicle: car('3', 'Logan'), reason: { kind: 'maintenance' } },
      ]} />
    );
    expect(screen.queryByText(/Louée jusqu'au/)).toBeNull();
    await fireEvent.press(screen.getByText('Voir'));
    expect(screen.getByText("Louée jusqu'au le 2026-12-12")).toBeTruthy();
    expect(screen.getByText(/En retard : retour attendu/)).toBeTruthy();
    expect(screen.getByText(/maintenance/i)).toBeTruthy();
  });
  it('« Décaler mes dates » seulement pour une voiture louée ou en retard, et appelle le calcul', async () => {
    const onShift = jest.fn();
    await render(
      <VehicleStep {...base} onShift={onShift} unavailable={[
        { vehicle: car('1', 'Sandero'), reason: { kind: 'booked', freeFrom: '2026-12-12T18:00:00Z' } },
        { vehicle: car('3', 'Logan'), reason: { kind: 'maintenance' } },
      ]} />
    );
    await fireEvent.press(screen.getByText('Voir'));
    expect(screen.getAllByText('Décaler mes dates')).toHaveLength(1);
    await fireEvent.press(screen.getByText('Décaler mes dates'));
    expect(onShift).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
  });
  it('réservation à réaffecter : le dit et propose les voitures libres (ou dit qu’il n’y en a pas)', async () => {
    await render(
      <VehicleStep {...base} reassign={{ '1': ['Dacia Logan'] , '2': [] }} unavailable={[
        { vehicle: car('1', 'Sandero'), reason: { kind: 'booked', freeFrom: '2026-12-12T18:00:00Z', toReassign: true } },
        { vehicle: car('2', 'Clio'), reason: { kind: 'booked', freeFrom: '2026-12-12T18:00:00Z', toReassign: true } },
      ]} />
    );
    await fireEvent.press(screen.getByText('Voir'));
    expect(screen.getAllByText('Réservation à réaffecter')).toHaveLength(2);
    expect(screen.getByText('Voitures libres pour elle : Dacia Logan')).toBeTruthy();
    expect(screen.getByText('Aucune voiture libre pour cette réservation.')).toBeTruthy();
  });
});
