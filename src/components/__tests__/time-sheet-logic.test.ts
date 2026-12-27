import { formatTime, minuteOptions, parseTime } from '../time-sheet-logic';

describe('sélecteur d\'heure', () => {
  it('lit une heure HH:MM, sinon prend l\'heure actuelle arrondie à 5 minutes', () => {
    expect(parseTime('09:30')).toEqual({ hour: 9, minute: 30 });
    expect(parseTime(null, new Date(2030, 0, 1, 14, 38))).toEqual({ hour: 14, minute: 40 });
    expect(parseTime('25:99', new Date(2030, 0, 1, 8, 2))).toEqual({ hour: 8, minute: 0 });
    expect(parseTime(null, new Date(2030, 0, 1, 8, 58))).toEqual({ hour: 8, minute: 0 });
  });
  it('minutes par pas de 5, la minute enregistrée reste choisissable', () => {
    expect(minuteOptions(30)).toHaveLength(12);
    expect(minuteOptions(32)).toContain(32);
    expect(minuteOptions(32)).toHaveLength(13);
  });
  it('formate sur deux chiffres', () => {
    expect(formatTime(7, 5)).toBe('07:05');
  });
});
