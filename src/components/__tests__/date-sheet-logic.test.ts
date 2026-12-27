import { clampDay, withYear, yearAllowed, yearPageStart, yearsOfPage } from '../date-sheet-logic';

describe('sélecteur de date', () => {
  it('pages de 12 années', () => {
    expect(yearPageStart(2027)).toBe(2016);
    expect(yearPageStart(2028)).toBe(2028);
    expect(yearsOfPage(2016)).toHaveLength(12);
    expect(yearsOfPage(2016)[11]).toBe(2027);
  });
  it('années permises selon les bornes', () => {
    expect(yearAllowed(1990, '2000-01-01', undefined)).toBe(false);
    expect(yearAllowed(2030, undefined, '2027-12-31')).toBe(false);
    expect(yearAllowed(2010, '2000-01-01', '2027-12-31')).toBe(true);
    expect(yearAllowed(1900)).toBe(true);
  });
  it('ramène un jour dans les bornes', () => {
    expect(clampDay('2020-05-01', '2024-01-01')).toBe('2024-01-01');
    expect(clampDay('2030-05-01', undefined, '2027-12-31')).toBe('2027-12-31');
    expect(clampDay('2025-05-01', '2024-01-01', '2027-12-31')).toBe('2025-05-01');
  });
  it('change l\'année en gardant le jour, même le 29 février', () => {
    expect(withYear('2024-03-15', 1990)).toBe('1990-03-15');
    expect(withYear('2024-02-29', 2025)).toBe('2025-02-28');
    expect(withYear('2024-02-29', 2028)).toBe('2028-02-29');
  });
});
