/** Logique pure du sélecteur d'heure : heures 0-23, minutes par pas de 5 (la minute déjà enregistrée reste toujours choisissable). */

export const HOURS = Array.from({ length: 24 }, (_, i) => i);
const STEP_MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);

export const pad2 = (n: number) => String(n).padStart(2, '0');

export function parseTime(time: string | null, now: Date = new Date()): { hour: number; minute: number } {
  const m = time ? /^(\d{1,2}):(\d{2})/.exec(time) : null;
  if (m && Number(m[1]) < 24 && Number(m[2]) < 60) return { hour: Number(m[1]), minute: Number(m[2]) };
  return { hour: now.getHours(), minute: Math.round(now.getMinutes() / 5) * 5 % 60 };
}

export function minuteOptions(current: number): number[] {
  return STEP_MINUTES.includes(current) ? STEP_MINUTES : [...STEP_MINUTES, current].sort((a, b) => a - b);
}

export const formatTime = (hour: number, minute: number) => `${pad2(hour)}:${pad2(minute)}`;
