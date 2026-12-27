/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import fr from '@/i18n/locales/fr.json';

const mockLookup = (dict: unknown, key: string): string => key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], dict) as string;
const mockTranslate = (key: string, options?: Record<string, unknown>) => {
  const count = typeof options?.count === 'number' ? options.count : null;
  const plural = count === null ? null : mockLookup(fr, `${key}_${count === 1 ? 'one' : 'other'}`);
  return (plural ?? mockLookup(fr, key) ?? key).replace(/\{\{(\w+)\}\}/g, (_, name) => String(options?.[name] ?? ''));
};
const mockPush = jest.fn();

jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: (...args: unknown[]) => mockPush(...args) } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: () => null }));
jest.mock('@/i18n/use-language', () => ({ useLanguage: () => ({ language: 'fr', t: mockTranslate }) }));

import { addDays, localDay } from '@/features/rentals/booking/day-availability';
import type { Rental } from '@/features/rentals/types';
import type { Vehicle } from '@/features/vehicles/types';

import { AvailabilitySection } from '../availability-section';

const vehicle = (id: string, modele: string): Vehicle => ({ id, marque: 'Dacia', modele, immatriculation: `1234 | A | ${id}`, statut: 'disponible', archivedAt: null } as unknown as Vehicle);

describe('Disponibilités de l’accueil', () => {
  beforeEach(() => mockPush.mockClear());

  it('propose seulement les voitures libres sur TOUTE la période par défaut, et réserve avec la voiture et les dates', async () => {
    const today = localDay(new Date());
    const tomorrow = addDays(today, 1);
    // « Logan » est libre aujourd'hui mais réservée demain : elle ne doit pas être proposée.
    const booked = { id: 'r1', vehicleId: 'logan', statut: 'confirmee', dateDebutPrevue: new Date(`${tomorrow}T09:00:00`).toISOString(), dateFinPrevue: new Date(`${tomorrow}T18:00:00`).toISOString() } as unknown as Rental;
    await render(<AvailabilitySection vehicles={[vehicle('logan', 'Logan'), vehicle('sandero', 'Sandero')]} rentals={[booked]} error={false} onRetry={jest.fn()} />);

    expect(screen.getByText('1 voiture libre')).toBeTruthy();
    expect(screen.getByText('Dacia Sandero')).toBeTruthy();
    expect(screen.queryByText('Dacia Logan')).toBeNull();

    await fireEvent.press(screen.getByLabelText(/Dacia Sandero\. Réserver cette voiture/));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/locations/nouveau', params: { vehicleId: 'sandero', date: today, endDate: addDays(today, 2) } });
  });

  it('les voitures occupées sont repliées, avec leur raison', async () => {
    const today = localDay(new Date());
    const booked = { id: 'r1', vehicleId: 'logan', statut: 'confirmee', dateDebutPrevue: new Date(`${today}T09:00:00`).toISOString(), dateFinPrevue: new Date(`${addDays(today, 5)}T18:00:00`).toISOString() } as unknown as Rental;
    await render(<AvailabilitySection vehicles={[vehicle('logan', 'Logan')]} rentals={[booked]} error={false} onRetry={jest.fn()} />);
    expect(screen.getByText('Aucune voiture libre')).toBeTruthy();
    await fireEvent.press(screen.getByText('1 occupée(s) sur cette période'));
    expect(screen.getByText('Dacia Logan')).toBeTruthy();
  });
});
