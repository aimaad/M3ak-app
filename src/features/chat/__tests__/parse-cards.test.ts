/* eslint-disable import/first -- les « jest.mock » doivent précéder les imports */
jest.mock('@/lib/supabase', () => ({ getSupabase: () => ({}) }));

import { parseCards } from '../api';

const proof = (over: Record<string, unknown> = {}) => ({
  damageId: 'd1', vehicleId: 'v1', vehicle: 'Sandero', plate: '5002', zone: 'toit', damageType: 'bosse', severity: 'leger', attribution: 'agence',
  customer: 'Client Un', rentalId: 'r1', rentalNumber: 'R-1', before: null, after: { at: '2026-09-01T09:00:00Z', photos: [{ id: 'p1', angle: 'avant', serverTime: null }, { nope: true }] },
  facts: [{ key: 'confirmed', ok: true, value: 'Ahmed' }, { key: 'inconnu', ok: true, value: null }], retenue: null, settlementId: 's1', reportSealed: true, ...over,
});

describe('parseCards : cartes « preuve » et « disponibilité » revérifiées côté app', () => {
  it('jamais de client si l’attribution n’est pas « location » ; faits et photos invalides écartés ; retenue null conservée', () => {
    const [card] = parseCards([{ type: 'proof', items: [proof()] }]);
    expect(card.type).toBe('proof');
    const item = (card as { items: Record<string, unknown>[] }).items[0];
    expect(item).toMatchObject({ attribution: 'agence', customer: null, rentalId: null, rentalNumber: null, settlementId: null, retenue: null, before: null });
    expect((item.facts as unknown[]).length).toBe(1);
    expect(((item.after as { photos: unknown[] }).photos)).toHaveLength(1);
  });
  it('attribution inconnue = incertaine ; carte sans identifiant ignorée', () => {
    const [card] = parseCards([{ type: 'proof', items: [proof({ attribution: 'quelconque' })] }]);
    expect((card as { items: { attribution: string }[] }).items[0].attribution).toBe('incertaine');
    expect(parseCards([{ type: 'proof', items: [proof({ damageId: null })] }])).toEqual([]);
  });
  it('retenue : montants numériques seulement, 8 lignes au plus', () => {
    const lines = Array.from({ length: 12 }, (_, n) => ({ label: `L${n}`, amount: n, adjustedFrom: null, reason: null, removed: false }));
    const [card] = parseCards([{ type: 'proof', items: [proof({ attribution: 'location', retenue: [...lines, { label: 'x', amount: '12' }] })] }]);
    expect(((card as { items: { retenue: unknown[] }[] }).items[0].retenue)).toHaveLength(8);
  });
  it('disponibilité : forme vérifiée, types de blocage inconnus ignorés', () => {
    const [card] = parseCards([{ type: 'availability', items: [{ vehicleId: 'v1', title: 'Sandero', plate: null, free: false, periodStart: 'a', periodEnd: 'b', blockers: [{ kind: 'rental', customer: 'C', until: 'x', toReassign: true }, { kind: 'pirate' }], nextSlot: { start: 's', end: 'e' }, accessoryShort: true, accessory: null }, { vehicleId: 'v2' }] }]);
    const items = (card as { items: { blockers: { toReassign: boolean }[]; nextSlot: unknown }[] }).items;
    expect(items).toHaveLength(1);
    expect(items[0].blockers).toHaveLength(1);
    expect(items[0].blockers[0].toReassign).toBe(true);
    expect(items[0].nextSlot).toEqual({ start: 's', end: 'e' });
  });
});
