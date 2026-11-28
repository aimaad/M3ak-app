// Lecture des anciens messages vocaux (bulle en lecture seule).

/** « 0:07 », « 1:25 ». */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Forme d'onde d'une bulle vocale : hauteurs (6 à 28 px) stables pour un même message. */
export function voiceBars(seed: string, count = 24): number[] {
  let state = 0;
  for (let i = 0; i < seed.length; i++) state = (state * 31 + seed.charCodeAt(i)) >>> 0;
  return Array.from({ length: count }, () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return 6 + Math.round((state / 0xffffffff) * 22);
  });
}

/** Part déjà lue d'un message vocal (0 à 1). */
export function playedFraction(currentSeconds: number, totalMs: number): number {
  return totalMs > 0 ? Math.max(0, Math.min(1, (currentSeconds * 1000) / totalMs)) : 0;
}
