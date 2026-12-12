import { noticeDocument, noticeParagraphs, NOTICE_UNREVIEWED, type NoticeInput } from '../notice';

const base: NoticeInput = {
  noticeId: 'n1', numero: 'MED-RES-1-1', issuedAt: '2026-10-20T10:00:00Z', reviewed: false, agency: { nom: 'Agence Test' },
  customerName: 'Ahmed Bennani', rentalNumero: 'RES-1', vehicleLabel: 'Dacia Logan', plate: '8921 | ب | 14',
  dueAt: '2026-10-15T10:00:00Z', daysLate: 5, mode: 'daily', contractSignedAt: '2026-10-11T09:00:00Z',
  amounts: { fee: 1500, daily: 300, perHour: 0, days: 4, rentalTotal: 1200, paid: 0, balance: 1200, totalDue: 2700, deposit: 3000, coverage: 100 },
};

describe('mise en demeure', () => {
  it('ne contient que des faits : dates, montants, références', () => {
    const text = noticeParagraphs(base).join('\n');
    expect(text).toContain('RES-1');
    expect(text).toContain('5 jours de retard entamés');
    expect(text).toContain('1 200 MAD');
    expect(text).toContain('1 500 MAD');
    expect(text).toContain('15 octobre 2026');
  });

  it('sans contrat signé : on cite la location, jamais un « contrat »', () => {
    const text = noticeParagraphs({ ...base, contractSignedAt: null }).join('\n');
    expect(text).toContain('Selon la location n° RES-1');
    expect(text).not.toContain('contrat de location');
    expect(noticeParagraphs(base).join('\n')).toContain('le contrat de location n° RES-1, signé le');
  });

  it('aucune menace ni mention de sanction pénale', () => {
    const text = JSON.stringify(noticeDocument(base)).toLowerCase();
    for (const word of ['pénal', 'penal', 'police', 'plainte', 'poursuite', 'tribunal', 'prison', 'vol ', 'détournement']) expect(text).not.toContain(word);
  });

  it('mode « ne pas facturer » : aucun frais de retard, total = location due', () => {
    const doc = noticeDocument({ ...base, mode: 'none', amounts: { ...base.amounts, fee: 0, totalDue: 1200 } });
    expect(doc.rows.map((r) => r.label)).not.toContain('Frais de retard');
    expect(doc.rows.at(-1)?.value).toBe('1 200 MAD');
  });

  it('mention « modèle à faire valider » tant que le propriétaire n\'a pas relu', () => {
    expect(noticeDocument(base).footer).toBe(NOTICE_UNREVIEWED);
    expect(noticeDocument({ ...base, reviewed: true }).footer).toBeNull();
  });

  it('un seul jour de retard : singulier', () => {
    expect(noticeParagraphs({ ...base, daysLate: 1 }).join(' ')).toContain('1 jour de retard entamé');
  });
});
