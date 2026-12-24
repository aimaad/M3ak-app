/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import fr from '@/i18n/locales/fr.json';

const mockLookup = (dict: unknown, key: string): string => key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], dict) as string;
const mockTranslate = (key: string, options?: Record<string, unknown>) => (mockLookup(fr, key) ?? key).replace(/\{\{(\w+)\}\}/g, (_, name) => String(options?.[name] ?? ''));

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useIsFocused: () => true }));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/i18n/use-language', () => ({ useLanguage: () => ({ language: 'fr', t: mockTranslate }) }));
jest.mock('@/features/rentals/late/late-ticket', () => ({ VehicleTile: () => null }));
jest.mock('@/features/rentals/tickets/hooks', () => ({ useNowTicker: () => Date.parse('2027-03-10T10:00:00Z') }));

import { ClosureCard } from '../closure-card';
import { closureChecklist } from '../closure';
import { DossierHero } from '../dossier-hero';
import { OutcomeCard } from '../outcome-card';
import { HistorySheet } from '@/features/rentals/late/history-sheet';
import type { RentalDisplayStatus, TicketRow } from '@/features/rentals/tickets/model';

const base: TicketRow = {
  id: 'r1', numero: 'LOC-1', displayStatus: 'sur_la_route', customerName: 'Sara Benali', customerPhone: '0661000001', vehicleId: 'v1', photoPath: null, vehicleLabel: 'DACIA LOGAN', plate: '8921 | ب | 14',
  start: '2027-03-08T09:00:00Z', end: '2027-03-12T09:00:00Z', departedAt: '2027-03-08T09:00:00Z', returnedAt: null, days: 4, contractStatus: null, depositStatus: null, caution: null, retained: null,
  amountsVisible: true, paymentStatus: null, balanceDue: null, advance: null, closureReason: null, retentionProposed: null, cancelledAt: null, cancelReason: null, cancelledBy: null,
};

const LABELS: Record<RentalDisplayStatus, string> = {
  a_venir: 'DÉPART DANS', sur_la_route: 'RETOUR DANS', retour_aujourdhui: 'RETOUR DANS', en_retard: 'EN RETARD DEPUIS', a_cloturer: 'RENDUE · À CLÔTURER', terminee: 'TERMINÉE', annulee: 'ANNULÉE',
};

describe('bandeau du dossier : un rendu pour chaque statut', () => {
  it.each(Object.keys(LABELS) as RentalDisplayStatus[])('%s', async (status) => {
    await render(<DossierHero row={{ ...base, displayStatus: status }} customerId="c1" customerSub="0661000001" vehiclePhotoPath={null} canAddPhoto={false} closedText={status === 'annulee' ? 'Annulée' : null} info="Agence" />);
    expect(screen.getByText(LABELS[status])).toBeTruthy();
    expect(screen.getByText('Sara Benali')).toBeTruthy();
  });
});

describe('carte « Clôturer le dossier »', () => {
  it('retenue et caution en attente : bouton « Valider la clôture » vers la retenue', async () => {
    const onValidate = jest.fn();
    await render(<ClosureCard items={closureChecklist({ settlementPending: true, depositHeld: true, balance: 0 })} canAct onValidate={onValidate} />);
    await fireEvent.press(screen.getByText('Valider la clôture'));
    expect(onValidate).toHaveBeenCalledWith('retenue');
  });
  it('seul le paiement reste : « Encaisser le reste »', async () => {
    const onValidate = jest.fn();
    await render(<ClosureCard items={closureChecklist({ settlementPending: false, depositHeld: false, balance: 300 })} canAct onValidate={onValidate} />);
    await fireEvent.press(screen.getByText('Encaisser le reste'));
    expect(onValidate).toHaveBeenCalledWith('paiement');
  });
  it('sans droit : pas de bouton, un message', async () => {
    await render(<ClosureCard items={closureChecklist({ settlementPending: true, depositHeld: false, balance: 0 })} canAct={false} onValidate={jest.fn()} />);
    expect(screen.queryByText('Valider la clôture')).toBeNull();
    expect(screen.getByText(/valide la clôture/)).toBeTruthy();
  });
  it('tout réglé : bouton « Confirmer la clôture » vers l\u2019écran de clôture définitive', async () => {
    const onValidate = jest.fn();
    await render(<ClosureCard items={closureChecklist({ settlementPending: false, depositHeld: false, balance: 0 })} canAct onValidate={onValidate} />);
    expect(screen.getByText("Tout est réglé : il ne reste qu'à confirmer la clôture.")).toBeTruthy();
    await fireEvent.press(screen.getByText('Confirmer la clôture'));
    expect(onValidate).toHaveBeenCalledWith('cloture');
  });
});

describe('bilan terminée / annulée', () => {
  it('lignes et bouton « Louer à nouveau »', async () => {
    const onCta = jest.fn();
    await render(<OutcomeCard title="BILAN" rows={['Voiture rendue le 8 mars', '320 km parcourus']} ctaLabel="Louer à nouveau à Sara" ctaNote="Infos reprises" onCta={onCta} />);
    expect(screen.getByText('320 km parcourus')).toBeTruthy();
    await fireEvent.press(screen.getByText('Louer à nouveau à Sara'));
    expect(onCta).toHaveBeenCalled();
  });
  it('sans action possible : pas de bouton', async () => {
    await render(<OutcomeCard title="BILAN" rows={['x']} ctaLabel="Louer à nouveau" ctaNote="n" onCta={null} />);
    expect(screen.queryByText('Louer à nouveau')).toBeNull();
  });
});

describe('historique paginé', () => {
  const rows = Array.from({ length: 19 }, (_, i) => ({ id: `e${i}`, title: `Événement ${i + 1}`, detail: 'd' }));
  it('8 lignes par page, « Suivant » puis « Précédent »', async () => {
    await render(<HistorySheet visible onClose={jest.fn()} rows={rows} />);
    expect(screen.getByText('Événement 1')).toBeTruthy();
    expect(screen.queryByText('Événement 9')).toBeNull();
    expect(screen.getByText('Page 1 sur 3')).toBeTruthy();
    await fireEvent.press(screen.getByText('Suivant'));
    expect(screen.getByText('Événement 9')).toBeTruthy();
    expect(screen.getByText('Page 2 sur 3')).toBeTruthy();
    await fireEvent.press(screen.getByText('Précédent'));
    expect(screen.getByText('Événement 1')).toBeTruthy();
  });
  it('une ligne cliquable ferme la feuille et ouvre la cible', async () => {
    const onClose = jest.fn();
    const onPress = jest.fn();
    await render(<HistorySheet visible onClose={onClose} rows={[{ id: 'a', title: 'Location · Sara', detail: 'x', onPress }]} />);
    await fireEvent.press(screen.getByLabelText('Location · Sara'));
    expect(onClose).toHaveBeenCalled();
    expect(onPress).toHaveBeenCalled();
  });
  it('liste vide : message', async () => {
    await render(<HistorySheet visible onClose={jest.fn()} rows={[]} />);
    expect(screen.getByText('Rien à afficher pour le moment.')).toBeTruthy();
  });
});
