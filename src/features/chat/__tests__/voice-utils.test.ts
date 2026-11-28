import { formatDuration, playedFraction, voiceBars } from '../voice-utils';

describe('vocal : utilitaires', () => {
  it('durée « m:ss »', () => {
    expect(formatDuration(7000)).toBe('0:07');
    expect(formatDuration(85_300)).toBe('1:25');
    expect(formatDuration(120_000)).toBe('2:00');
    expect(formatDuration(-5)).toBe('0:00');
  });
  it('barres d’une bulle vocale : stables pour un même message, entre 6 et 28 px', () => {
    const a = voiceBars('chemin/audio.wav');
    expect(a).toHaveLength(24);
    expect(voiceBars('chemin/audio.wav')).toEqual(a);
    expect(voiceBars('autre.wav')).not.toEqual(a);
    expect(Math.min(...a)).toBeGreaterThanOrEqual(6);
    expect(Math.max(...a)).toBeLessThanOrEqual(28);
  });
  it('part déjà lue', () => {
    expect(playedFraction(3.5, 7000)).toBe(0.5);
    expect(playedFraction(10, 7000)).toBe(1);
    expect(playedFraction(1, 0)).toBe(0);
  });
});
