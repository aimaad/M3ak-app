import { coverDocument, historyLine, type CoverInput } from '../file-cover';
import type { HistoryItem } from '../model';

const history: HistoryItem[] = [
  { id: 'a', at: '2026-10-20T01:06:00Z', key: 'callsResult', params: { count: 2, result: 'no_answer' }, by: 'Karim' },
  { id: 'b', at: '2026-10-15T10:00:00Z', key: 'overdue', params: {}, by: null },
];
const base: CoverInput = {
  numero: 'DNR-RES-1-1', issuedAt: '2026-10-21T10:00:00Z', agency: { nom: 'Agence' }, customerName: 'Ahmed Bennani', rentalNumero: 'RES-1',
  vehicleLabel: 'Dacia Logan', plate: '8921 | ب | 14', dueAt: '2026-10-15T10:00:00Z', daysLate: 6, mode: 'daily', history,
  amounts: { fee: 1800, daily: 300, perHour: 0, days: 4, rentalTotal: 1200, paid: 0, balance: 1200, totalDue: 3000, deposit: 3000, coverage: 100 },
};

describe('dossier de non-restitution : page de garde', () => {
  it('historique : appels regroupés, auteur et heure du Maroc', () => {
    expect(historyLine(history[0]).what).toBe('Appels · pas de réponse ×2 — par Karim');
    expect(historyLine(history[1]).what).toContain('automatique');
    expect(historyLine(history[0]).when).toContain('20 octobre 2026');
  });

  it('contient les faits et l\'historique, sans qualification juridique', () => {
    const doc = coverDocument(base);
    expect(doc.sections?.[0].rows).toHaveLength(2);
    expect(doc.rows.at(-2)?.value).toBe('3 000 MAD');
    const text = JSON.stringify(doc).toLowerCase();
    for (const word of ['pénal', 'plainte', 'police', 'tribunal', 'vol ']) expect(text).not.toContain(word);
  });

  it('mode « ne pas facturer » : pas de frais de retard', () => {
    const doc = coverDocument({ ...base, mode: 'none', amounts: { ...base.amounts, fee: 0, totalDue: 1200 } });
    expect(doc.rows.map((r) => r.label)).not.toContain('Frais de retard');
  });
});
