import { buildCards, damageChoiceFrom, redactMoneyText, resultForRole, systemPrompt, toRpcCall, withDamageChoice, type ProofItem } from '../../../../supabase/functions/chat-m3ak/logic';

const D1 = 'd1000000-0000-4000-8000-000000000001';
const D2 = 'd1000000-0000-4000-8000-000000000002';
const V1 = 'f1000000-0000-4000-8000-000000000001';
const R1 = 'a1000000-0000-4000-8000-000000000001';
const S1 = '5e000000-0000-4000-8000-000000000001';
const P1 = 'b0000000-0000-4000-8000-000000000001';
const P2 = 'b0000000-0000-4000-8000-000000000002';

const damage = (over: Record<string, unknown> = {}) => ({
  damage_id: D1, vehicle_id: V1, vehicle: 'Dacia Sandero', plate: '5002-B-14', zone: 'portiere_arriere_droit', damage_type: 'rayure', severity: 'modere', repair_status: 'actif',
  attribution: 'location', responsible: { type: 'customer', rental_id: R1, rental_number: 'R-0001', customer: 'Client Un' },
  before: { inspection_id: V1, type: 'depart', at: '2026-09-01T09:00:00Z', signed: true, signed_at: '2026-09-01T09:05:00Z', has_position: true, photos: [{ photo_id: P1, angle: 'arriere_droit', server_time: '2026-09-01T09:01:00Z' }] },
  before_missing: false,
  after: { inspection_id: D1, type: 'retour', at: '2026-09-06T17:00:00Z', signed: false, signed_at: null, has_position: true, photos: [{ photo_id: P2, angle: 'arriere_droit', server_time: '2026-09-06T16:50:00Z' }] },
  confirmed_by: 'Ahmed Bennani', confirmed_at: '2026-09-06T17:10:00Z',
  settlement: { id: S1, rental_id: R1, client_signed_at: '2026-09-06T17:30:00Z', validated_at: '2026-09-06T17:40:00Z', report_sealed: true },
  retenue_visible: true, retenue: [{ label: 'Rayure portière', amount: 450, adjusted_from: 600, adjust_reason: 'Client a payé une partie', removed: false }],
  ...over,
});

describe('outils de preuve : demandes de l’IA validées', () => {
  it('damage_history exige un véhicule et nettoie la zone', () => {
    expect(toRpcCall('damage_history', { vehicle: 'Sandero 5002', zone: 'portière arrière droite' })).toEqual({ fn: 'chat_tool_damage_history', params: { p_vehicle: 'Sandero 5002', p_zone: 'portière arrière droite' } });
    expect(toRpcCall('damage_history', { zone: 'toit' })).toBeNull();
    expect(toRpcCall('damage_history', { vehicle: "x%'; drop table--", zone: 12 })).toEqual({ fn: 'chat_tool_damage_history', params: { p_vehicle: "x '; drop table--", p_zone: null } });
  });
  it('vehicle_availability exige un véhicule, des dates ISO valides et un accessoire texte', () => {
    expect(toRpcCall('vehicle_availability', { vehicle: 'Sandero 5002', from: '2030-06-10T00:00:00+01:00', to: '2030-06-15T00:00:00+01:00', accessory: 'siège bébé' })).toEqual({
      fn: 'chat_tool_vehicle_availability', params: { p_vehicle: 'Sandero 5002', p_from: '2030-06-09T23:00:00.000Z', p_to: '2030-06-14T23:00:00.000Z', p_accessory: 'siège bébé' } });
    expect(toRpcCall('vehicle_availability', { from: '2030-06-10' })).toBeNull();
    expect(toRpcCall('vehicle_availability', { vehicle: 'X', from: 'pas une date', to: 3 })).toEqual({ fn: 'chat_tool_vehicle_availability', params: { p_vehicle: 'X', p_from: null, p_to: null, p_accessory: null } });
  });
  it('la consigne interdit de deviner', () => {
    const prompt = systemPrompt(new Date('2026-11-28T10:00:00Z'), 'fr', 'employee');
    expect(prompt).toContain('damage_history');
    expect(prompt).toContain('vehicle_availability');
    expect(prompt).toContain('attribution incertaine');
    expect(prompt).toContain('before_missing');
  });
});

describe('preuves : montants selon le rôle', () => {
  it('l’employé garde les lignes de retenue renvoyées par la base, mais aucun prix, remise ni barème', () => {
    const row = damage({ rental_price: 3000, remise_montant: 100, tarif: 'secret', responsible: { type: 'customer', rental_id: R1, customer: 'Client Un', total_price: 999 } });
    const seen = resultForRole('damage_history', [row], 'employee') as Record<string, unknown>[];
    expect(JSON.stringify(seen)).not.toMatch(/3000|remise|secret|999/);
    expect((seen[0].retenue as { amount: number }[])[0].amount).toBe(450);
  });
  it('sans droit sur la retenue (base : null), l’employé ne reçoit aucun montant', () => {
    const seen = resultForRole('damage_history', [damage({ retenue_visible: false, retenue: null })], 'employee') as Record<string, unknown>[];
    expect(seen[0].retenue).toBeNull();
    expect(JSON.stringify(seen)).not.toMatch(/450|600/);
    const card = buildCards([{ tool: 'damage_history', data: seen }], 'damage_history')[0] as { items: ProofItem[] };
    expect(card.items[0].retenue).toBeNull();
    expect(JSON.stringify(card)).not.toMatch(/450|600/);
  });
  it('le texte du modèle reste masqué pour un non-propriétaire', () => {
    expect(redactMoneyText('Retenue de 450 MAD', 'employee')).not.toContain('450');
  });
});

describe('carte « preuve » : jamais devinée', () => {
  const card = (rows: unknown[]) => (buildCards([{ tool: 'damage_history', data: rows }], 'damage_history')[0] as { type: string; items: ProofItem[] } | undefined);

  it('attribuée à une location : client, numéro, photos avant/après, faits cochés, retenue avec raison', () => {
    const c = card([damage()])!;
    expect(c.type).toBe('proof');
    const item = c.items[0];
    expect(item).toMatchObject({ damageId: D1, attribution: 'location', customer: 'Client Un', rentalNumber: 'R-0001', settlementId: S1, reportSealed: true });
    expect(item.before?.photos[0]).toEqual({ id: P1, angle: 'arriere_droit', serverTime: '2026-09-01T09:01:00.000Z' });
    expect(item.after?.photos[0].id).toBe(P2);
    const ok = Object.fromEntries(item.facts.map((f) => [f.key, f.ok]));
    expect(ok).toEqual({ before_inspection: true, before_signed: true, after_inspection: true, after_signed: false, position: true, confirmed: true, client_signed: true, retenue_validated: true });
    expect(item.retenue).toEqual([{ label: 'Rayure portière', amount: 450, adjustedFrom: 600, reason: 'Client a payé une partie', removed: false }]);
  });
  it('attribution incertaine (départ sauté) : aucun client, aucune location désignée', () => {
    const item = card([damage({ attribution: 'incertaine', responsible: { type: 'unknown', reason: 'departure_skipped', candidate_rental_id: R1, candidate_rental_number: 'R-0001' }, before: null, before_missing: true })])!.items[0];
    expect(item.attribution).toBe('incertaine');
    expect(item.customer).toBeNull();
    expect(item.rentalId).toBeNull();
    expect(item.settlementId).toBeNull();
    expect(item.facts.find((f) => f.key === 'before_inspection')?.ok).toBe(false);
  });
  it('même si le serveur envoyait un client avec « agence », la carte ne le montre pas', () => {
    const item = card([damage({ attribution: 'agence', responsible: { type: 'agency', customer: 'Client Un', rental_id: R1 } })])!.items[0];
    expect(item.customer).toBeNull();
    expect(item.rentalNumber).toBeNull();
  });
  it('identifiants invalides ignorés, trois dommages au plus, taille bornée', () => {
    expect(card([damage({ damage_id: 'pas-un-uuid' })])).toBeUndefined();
    const many = Array.from({ length: 6 }, (_, n) => damage({ damage_id: `d1000000-0000-4000-8000-00000000000${n}` }));
    expect(card(many)!.items).toHaveLength(3);
    const heavy = Array.from({ length: 3 }, (_, n) => damage({ damage_id: `d1000000-0000-4000-8000-00000000000${n}`, retenue: Array.from({ length: 40 }, (_, k) => ({ label: 'x'.repeat(120), amount: k + 1, adjust_reason: 'y'.repeat(200) })) }));
    expect(JSON.stringify(card(heavy)!.items).length).toBeLessThanOrEqual(16_000);
  });
  it('photos refusées par la forme : seules celles avec un identifiant valide sont gardées', () => {
    const item = card([damage({ before: { at: '2026-09-01T09:00:00Z', photos: [{ photo_id: 'x' }, { photo_id: P1, angle: 'avant', server_time: 'n/a' }] } })])!.items[0];
    expect(item.before?.photos).toEqual([{ id: P1, angle: 'avant', serverTime: null }]);
  });
  it('deux dommages mais un seul outil exécuté : la carte de preuves est montrée sans « show »', () => {
    expect(buildCards([{ tool: 'damage_history', data: [damage(), damage({ damage_id: D2 })] }], undefined)[0].type).toBe('proof');
  });
});

describe('carte « disponibilité »', () => {
  const NEXT = { start: '2030-06-15T00:00:00Z', end: '2030-06-20T00:00:00Z' };
  const row = (over: Record<string, unknown> = {}) => ({
    vehicle_id: V1, vehicle: 'Dacia Sandero', plate: '5002-B-14', free: false, period_start: '2030-06-10T00:00:00Z', period_end: '2030-06-15T00:00:00Z',
    blockers: [{ kind: 'rental', rental_id: R1, rental_number: 'R-0001', customer: 'Client Un', from: '2030-06-08T00:00:00Z', until: '2030-06-12T18:00:00Z', to_reassign: false }],
    accessories_short: [], next_slot_start: NEXT.start, next_slot_end: NEXT.end, accessory: null, ...over,
  });
  const build = (rows: unknown[]) => buildCards([{ tool: 'vehicle_availability', data: rows }], 'vehicle_availability')[0] as { type: string; items: { free: boolean; blockers: { kind: string; until: string | null; customer: string | null }[]; nextSlot: { start: string; end: string } | null; accessoryShort: boolean }[] } | undefined;

  it('voiture louée : ce qui bloque, jusqu’à quand, et le prochain créneau', () => {
    const item = build([row()])!.items[0];
    expect(item.free).toBe(false);
    expect(item.blockers[0]).toMatchObject({ kind: 'rental', customer: 'Client Un', until: '2030-06-12T18:00:00.000Z' });
    expect(item.nextSlot).toEqual({ start: '2030-06-15T00:00:00.000Z', end: '2030-06-20T00:00:00.000Z' });
  });
  it('retour en retard : « retour attendu » sans date de fin', () => {
    const item = build([row({ blockers: [{ kind: 'late_return', customer: 'Client Un', expected_since: '2030-06-09T10:00:00Z' }] })])!.items[0];
    expect(item.blockers[0].kind).toBe('late_return');
  });
  it('libre et accessoire manquant sont signalés ; type de blocage inconnu ignoré ; aucune ligne sans dates', () => {
    const free = build([row({ free: true, blockers: [], accessories_short: [{ key: 'siege_bebe' }] })])!.items[0];
    expect(free.free).toBe(true);
    expect(free.accessoryShort).toBe(true);
    expect(build([row({ blockers: [{ kind: 'autre' }] })])!.items[0].blockers).toEqual([]);
    expect(build([row({ period_start: null })])).toBeUndefined();
  });
});

describe('agence de la session', () => {
  it('les deux nouveaux outils reçoivent l’agence ; les autres appels restent inchangés', () => {
    const { scopeToAgency } = jest.requireActual('../../../../supabase/functions/chat-m3ak/logic') as typeof import('../../../../supabase/functions/chat-m3ak/logic');
    const A = 'aaaaaaaa-0000-4000-8000-000000000001';
    expect(scopeToAgency(toRpcCall('damage_history', { vehicle: 'X' })!, A).params.p_agency).toBe(A);
    expect(scopeToAgency(toRpcCall('vehicle_availability', { vehicle: 'X' })!, A).params.p_agency).toBe(A);
    expect(scopeToAgency(toRpcCall('fleet', {})!, A).params).toEqual({});
  });
});

describe('confirmation du dommage visé et état payé / réparé', () => {
  it('damage_history accepte un dommage précis (identifiant valide seulement)', () => {
    expect(toRpcCall('damage_history', { damage_id: D1 })).toEqual({ fn: 'chat_tool_damage_history', params: { p_vehicle: null, p_zone: null, p_damage: D1 } });
    expect(toRpcCall('damage_history', { damage_id: 'pas-un-uuid' })).toBeNull();
  });

  it('les refus et la confirmation venant de l\'app sont filtrés puis imposés à l\'outil', () => {
    expect(damageChoiceFrom({ rejected: [D1, 'x', D1, 12, D2], confirmed: 'zzz' })).toEqual({ rejected: [D1, D2], confirmed: null });
    expect(damageChoiceFrom({ confirmed: D2 })).toEqual({ rejected: [], confirmed: D2 });
    const base = { fn: 'chat_tool_damage_history', params: { p_vehicle: 'Sandero', p_zone: 'toit' } };
    expect(withDamageChoice(base, { rejected: [D1], confirmed: null }).params).toMatchObject({ p_exclude: [D1] });
    expect(withDamageChoice(base, { rejected: [D1], confirmed: D2 }).params).toMatchObject({ p_damage: D2 });
    expect(withDamageChoice(base, { rejected: [], confirmed: null })).toBe(base);
    const other = { fn: 'chat_tool_rentals', params: {} };
    expect(withDamageChoice(other, { rejected: [D1], confirmed: D2 })).toBe(other);
  });

  it('question « c\'est ce dommage ? » : une seule carte, le premier dommage, marquée « confirm »', () => {
    const rows = [damage(), damage({ damage_id: D2 })];
    const cards = buildCards([{ tool: 'damage_history', data: rows }], 'damage_history', new Date(), true);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ type: 'proof', confirm: true });
    expect((cards[0] as { items: ProofItem[] }).items.map((i) => i.damageId)).toEqual([D1]);
    const plain = buildCards([{ tool: 'damage_history', data: rows }], 'damage_history');
    expect((plain[0] as { items: ProofItem[] }).items).toHaveLength(2);
    expect((plain[0] as { confirm?: boolean }).confirm).toBeUndefined();
  });

  it('payé / réparé : repris de l\'outil, « payé » jamais pour un dommage sans locataire responsable', () => {
    const paid = buildCards([{ tool: 'damage_history', data: [damage({ paid_by_renter: true, paid_at: '2026-03-01T10:00:00Z', repair_status: 'repare', repaired_at: '2026-03-05T10:00:00Z' })] }], 'damage_history');
    expect((paid[0] as { items: ProofItem[] }).items[0]).toMatchObject({ paidByRenter: true, repaired: true });
    const agency = buildCards([{ tool: 'damage_history', data: [damage({ attribution: 'agence', paid_by_renter: true })] }], 'damage_history');
    expect((agency[0] as { items: ProofItem[] }).items[0].paidByRenter).toBe(false);
  });

  it('la consigne parle de payé / réparé et de la question de confirmation', () => {
    const prompt = systemPrompt(new Date('2026-06-01T10:00:00Z'), 'fr', 'owner');
    expect(prompt).toContain('paid_by_renter');
    expect(prompt).toContain('"confirm":true');
    expect(prompt).toContain('NON payé');
  });
});
