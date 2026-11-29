// Banc d'essai de l'IA : une photo, un type de contrôle, le résultat tel que l'inspection le verrait. Rien n'est enregistré.
import { getSupabase } from '@/lib/supabase';

import type { BBox } from '../../../supabase/functions/_shared/inspection-v2';

export type LabMode = 'carrosserie' | 'jante' | 'interieur' | 'comparaison';
export const LAB_MODES: LabMode[] = ['carrosserie', 'jante', 'interieur', 'comparaison'];

export type LabFinding = { zone: string; type: string; severity: 'leger' | 'modere' | 'grave'; confidence: number; toVerify: boolean; isNew: boolean; bbox: BBox | null };
export type LabResult = {
  mode: LabMode; model: string; promptVersion: string; costUsd: number | null;
  findings?: LabFinding[]; difficultConditions?: boolean; reason?: string | null;
  interior?: { cleanliness: string; reason: string | null; view: string; lighting: string; sharp: boolean };
};

export class LabError extends Error {
  constructor(public code: string) { super(code); }
}

/** Lit un résultat du serveur (jamais de confiance aveugle) ; null s'il est inutilisable. */
export function parseLabResult(body: unknown): LabResult | null {
  const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  if (b.ok !== true || typeof b.model !== 'string' || !LAB_MODES.includes(b.mode as LabMode)) return null;
  const findings = Array.isArray(b.findings)
    ? b.findings.flatMap((item): LabFinding[] => {
        const f = (typeof item === 'object' && item !== null ? item : {}) as Record<string, unknown>;
        if (typeof f.zone !== 'string' || typeof f.type !== 'string' || (f.severity !== 'leger' && f.severity !== 'modere' && f.severity !== 'grave')) return [];
        const raw = f.bbox as Record<string, unknown> | null;
        const bbox = raw && [raw.x, raw.y, raw.w, raw.h].every((n) => typeof n === 'number') ? ({ x: raw.x, y: raw.y, w: raw.w, h: raw.h } as BBox) : null;
        return [{ zone: f.zone, type: f.type, severity: f.severity, confidence: Number(f.confidence) || 0, toVerify: f.toVerify === true, isNew: f.isNew !== false, bbox }];
      })
    : undefined;
  const i = b.interior as Record<string, unknown> | undefined;
  return {
    mode: b.mode as LabMode, model: b.model, promptVersion: String(b.promptVersion ?? ''), costUsd: typeof b.costUsd === 'number' ? b.costUsd : null,
    findings, difficultConditions: b.difficultConditions === true, reason: typeof b.reason === 'string' ? b.reason : null,
    interior: i ? { cleanliness: String(i.cleanliness ?? 'inconnu'), reason: typeof i.reason === 'string' ? i.reason : null, view: String(i.view ?? 'inconnu'), lighting: String(i.lighting ?? ''), sharp: i.sharp === true } : undefined,
  };
}

export async function runAiLab(agencyId: string, mode: LabMode, imageBase64: string, imageBeforeBase64?: string): Promise<LabResult> {
  const { data, error } = await getSupabase().functions.invoke('test-ai-photo', { body: { agencyId, mode, imageBase64, ...(mode === 'comparaison' ? { imageBeforeBase64 } : {}) } });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    throw new LabError(typeof status === 'number' ? `http_${status}` : 'network');
  }
  const result = parseLabResult(data);
  if (!result) throw new LabError(String((data as { error?: unknown } | null)?.error ?? 'invalid_response'));
  return result;
}
