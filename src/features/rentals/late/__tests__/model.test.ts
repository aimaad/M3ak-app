import {
  callEntries, confirmKeyFor, feeSentence, fillTemplate, firstNameOf, fuelWord, groupCalls, initialsOf, ladderOf, lateHistory, lateSpan, maskPhone,
  minutesLateNow, localShort, localTime, shortName, parseOverview, paymentLine, type LateEvent,
} from '../model';

const ev = (action: string, at: string, firstName: string | null = 'Imad', result: string | null = null): LateEvent => ({ action, at, firstName, result });

describe('durée du retard', () => {
  it('jours entiers ; sous 24 h les heures ; sous 1 h les minutes ; jamais zéro', () => {
    expect(lateSpan(58 * 1440 + 9 * 60)).toEqual({ unit: 'day', value: 58 });
    expect(lateSpan(1440)).toEqual({ unit: 'day', value: 1 });
    expect(lateSpan(1439)).toEqual({ unit: 'hour', value: 23 });
    expect(lateSpan(5 * 60 + 30)).toEqual({ unit: 'hour', value: 5 });
    expect(lateSpan(59)).toEqual({ unit: 'minute', value: 59 });
    expect(lateSpan(0)).toEqual({ unit: 'minute', value: 1 });
  });
  it('minutes depuis la lecture du serveur', () => {
    expect(minutesLateNow(100, 1_000_000, 1_000_000 + 5 * 60_000 + 10)).toBe(105);
    expect(minutesLateNow(100, 1_000_000, 500)).toBe(100);
  });
});

describe('petits formats', () => {
  it('carburant en mots, au quart le plus proche', () => {
    expect(fuelWord(8)).toBe('full'); expect(fuelWord(6)).toBe('threeQuarters'); expect(fuelWord(4)).toBe('half'); expect(fuelWord(2)).toBe('quarter'); expect(fuelWord(0)).toBe('reserve');
    expect(fuelWord(null, 100)).toBe('full'); expect(fuelWord(null, 50)).toBe('half'); expect(fuelWord(null, null)).toBeNull();
  });
  it('téléphone masqué au milieu', () => {
    expect(maskPhone('0661234542')).toBe('06 61 •• •• 42');
    expect(maskPhone('+212661234542')).toBe('06 61 •• •• 42');
    expect(maskPhone('661234542')).toBe('06 61 •• •• 42');
    expect(maskPhone(null)).toBeNull();
    expect(maskPhone('12')).toBeNull();
  });
  it('prénom et initiales', () => {
    expect(firstNameOf('Imadeddine Bouchnef')).toBe('Imadeddine');
    expect(initialsOf('Imadeddine Bouchnef')).toBe('IB');
  });
  it('heure du téléphone : « retour prévu dépassé » a exactement l\'heure de retour prévue', () => {
    const due = new Date(2026, 9, 14, 18, 0).toISOString(); // 14 oct. 18:00, heure locale
    expect(localTime(due)).toBe('18:00');
    expect(localShort(due, new Date(2026, 9, 14, 20, 0).getTime(), 'fr', 'auj.')).toBe('auj. 18:00');
    expect(localShort(due, new Date(2026, 11, 12, 20, 0).getTime(), 'fr', 'auj.')).toMatch(/^14 oct\.? 18:00$/);
  });
  it('nom court', () => {
    expect(shortName('Karim Benali')).toBe('Karim B.');
    expect(shortName('Karim')).toBe('Karim');
  });
});

describe('appels : regroupement', () => {
  it('un résultat prend l\'appel lancé juste avant (une seule entrée)', () => {
    const entries = callEntries([ev('rental_reminder_call', '2026-07-12T01:00:00Z'), ev('rental_call_result', '2026-07-12T01:03:00Z', 'Imad', 'no_answer')]);
    expect(entries).toEqual([{ at: '2026-07-12T01:00:00Z', firstName: 'Imad', result: 'no_answer' }]);
  });
  it('appel lancé sans résultat : « lancé » ; résultat seul (sans lancement) : gardé', () => {
    const entries = callEntries([ev('rental_reminder_call', '2026-07-12T01:00:00Z'), ev('rental_call_result', '2026-07-12T05:00:00Z', 'Imad', 'joint')]);
    expect(entries.map((e) => e.result)).toEqual([null, 'joint']);
  });
  it('le résultat ne vole pas l\'appel d\'un AUTRE employé', () => {
    const entries = callEntries([ev('rental_reminder_call', '2026-07-12T01:00:00Z', 'Sara'), ev('rental_call_result', '2026-07-12T01:02:00Z', 'Imad', 'joint')]);
    expect(entries).toHaveLength(2);
  });
  it('deux appels à moins de 10 minutes, même résultat : une ligne ×2 (02:01 → 02:06)', () => {
    const groups = groupCalls([{ at: '2026-12-12T02:01:00Z', firstName: 'Imad', result: 'no_answer' }, { at: '2026-12-12T02:06:00Z', firstName: 'Imad', result: 'no_answer' }]);
    expect(groups).toEqual([{ count: 2, result: 'no_answer', firstAt: '2026-12-12T02:01:00Z', lastAt: '2026-12-12T02:06:00Z', firstName: 'Imad' }]);
  });
  it('résultat différent, ou plus de 10 minutes : lignes séparées', () => {
    expect(groupCalls([{ at: '2026-12-12T02:01:00Z', firstName: 'Imad', result: 'no_answer' }, { at: '2026-12-12T02:06:00Z', firstName: 'Imad', result: 'joint' }])).toHaveLength(2);
    expect(groupCalls([{ at: '2026-12-12T02:01:00Z', firstName: 'Imad', result: 'no_answer' }, { at: '2026-12-12T02:20:00Z', firstName: 'Imad', result: 'no_answer' }])).toHaveLength(2);
  });
  it('la chaîne de 3 appels espacés de 8 minutes reste un seul groupe (écart mesuré avec le précédent)', () => {
    const e = ['02:00', '02:08', '02:16'].map((h) => ({ at: `2026-12-12T${h}:00Z`, firstName: 'Imad', result: 'no_answer' as const }));
    expect(groupCalls(e)).toHaveLength(1);
    expect(groupCalls(e)[0].count).toBe(3);
  });
});

describe('étapes de relance calculées depuis l\'historique', () => {
  it('rien fait : 1 et 2 à faire, 3 et 4 grisées', () => {
    expect(ladderOf([]).states).toEqual(['current', 'current', 'todo', 'todo']);
  });
  it('appel noté : étape 1 faite ; message envoyé : étape 2 faite ; alors la mise en demeure devient proposée', () => {
    const l1 = ladderOf([ev('rental_reminder_call', '2026-07-12T01:00:00Z')]);
    expect(l1.states).toEqual(['done', 'current', 'todo', 'todo']);
    const l2 = ladderOf([ev('rental_reminder_call', '2026-07-12T01:00:00Z'), ev('rental_late_message', '2026-07-12T01:10:00Z')]);
    expect(l2.states).toEqual(['done', 'done', 'current', 'todo']);
    expect(l2.messageAt).toBe('2026-07-12T01:10:00Z');
  });
  it('mise en demeure émise : étape 3 faite, dossier proposé ; dossier : étape 4 faite', () => {
    const base = [ev('rental_reminder_call', '2026-07-12T01:00:00Z'), ev('rental_late_message', '2026-07-12T01:10:00Z'), ev('rental_late_notice', '2026-07-13T09:00:00Z')];
    expect(ladderOf(base).states).toEqual(['done', 'done', 'done', 'current']);
    expect(ladderOf([...base, ev('rental_late_file', '2026-07-15T09:00:00Z')]).states).toEqual(['done', 'done', 'done', 'done']);
  });
  it('confirmations avant l\'étape 3 / 4', () => {
    expect(confirmKeyFor(3, ladderOf([]))).toBe('noCall');
    expect(confirmKeyFor(3, ladderOf([ev('rental_reminder_call', '2026-07-12T01:00:00Z')]))).toBe('noMessage');
    expect(confirmKeyFor(3, ladderOf([ev('rental_reminder_call', '2026-07-12T01:00:00Z'), ev('rental_late_message', '2026-07-12T01:10:00Z')]))).toBeNull();
    expect(confirmKeyFor(4, ladderOf([]))).toBe('noNotice');
    expect(confirmKeyFor(4, ladderOf([ev('rental_late_notice', '2026-07-12T01:10:00Z')]))).toBeNull();
  });
});

describe('message de relance', () => {
  it('remplit le modèle ; une variable vide ne laisse pas de trou', () => {
    expect(fillTemplate('Bonjour {{name}}, la {{vehicle}} devait être rendue le {{date}}.{{fee}} Merci.', { name: 'Imad', vehicle: 'Peugeot 208', date: '14 octobre', fee: '' })).toBe('Bonjour Imad, la Peugeot 208 devait être rendue le 14 octobre. Merci.');
    expect(fillTemplate('Frais : {{fee}} .', { fee: '250 MAD par jour' })).toBe('Frais : 250 MAD par jour.');
  });
  it('phrase des frais : par jour, par heure plafonnée, rien sans droit ou sans facturation', () => {
    const a = { fee: 750, daily: 250, perHour: 50, days: 3, rentalTotal: 750, paid: 0, balance: 750, totalDue: 1500, deposit: 2000, coverage: 100 };
    expect(feeSentence('daily', a)).toEqual({ key: 'perDay', params: { daily: 250 } });
    expect(feeSentence('extend', a)?.key).toBe('perDay');
    expect(feeSentence('hourly', a)).toEqual({ key: 'perHour', params: { perHour: 50, daily: 250 } });
    expect(feeSentence('none', a)).toBeNull();
    expect(feeSentence('daily', null)).toBeNull();
  });
});

describe('paiement de la location', () => {
  it('rien payé, partiel, payé', () => {
    expect(paymentLine({ paid: 0, balance: 750, rentalTotal: 750 }).kind).toBe('none');
    expect(paymentLine({ paid: 450, balance: 300, rentalTotal: 750 }).kind).toBe('partial');
    expect(paymentLine({ paid: 750, balance: 0, rentalTotal: 750 }).kind).toBe('paid');
  });
});

describe('lecture de la réponse du serveur', () => {
  const raw = {
    rental_id: 'r1', numero: 'RES-1', display_status: 'en_retard', due_at: '2026-10-14T18:00:00Z', minutes_late: 83000, days_started: 58, mode: 'daily', tolerance: 60,
    fee_running: true, deposit_insufficient: true,
    amounts: { fee: 14500, daily: 250, per_hour: 50, days: 3, rental_total: 750, paid: 0, balance: 750, total_due: 15250, deposit: 2000, coverage: 13 },
    blocked: [{ id: 'x', numero: 'RES-2', customer_id: 'c2', customer_name: 'Karim Benali', start: '2026-12-19T09:00:00Z', end: '2026-12-26T09:00:00Z' }],
    customer: { id: 'c1', name: 'Imad B', cin_masked: 'AB•••412', rentals: 4, previous_late: 1, address: 'Rue 1', blocked: false, blocked_at: null },
    can_block: true, message: null, events: [{ action: 'rental_late_message', at: '2026-12-12T01:00:00Z', first_name: 'Imad', result: null }, { action: '', at: 'x' }],
  };
  it('montants, réservations bloquées, client, événements', () => {
    const o = parseOverview(raw);
    expect(o.amounts?.totalDue).toBe(15250);
    expect(o.amounts?.coverage).toBe(13);
    expect(o.blocked[0].customerName).toBe('Karim Benali');
    expect(o.customer).toMatchObject({ cinMasked: 'AB•••412', rentals: 4, previousLate: 1, address: 'Rue 1', blocked: false });
    expect(o.events).toHaveLength(1);
    expect(o.mode).toBe('daily');
    expect(o.canBlock).toBe(true);
  });
  it('sans droit : amounts NULL, aucun chiffre inventé', () => {
    const o = parseOverview({ ...raw, amounts: null, can_block: false });
    expect(o.amounts).toBeNull();
    expect(o.feeRunning).toBe(true);
    expect(o.canBlock).toBe(false);
  });
  it('réponse vide ou inattendue : valeurs neutres', () => {
    const o = parseOverview(null);
    expect(o.amounts).toBeNull(); expect(o.blocked).toEqual([]); expect(o.events).toEqual([]); expect(o.mode).toBe('hourly');
  });
});

describe('historique', () => {
  it('du plus récent au plus ancien, appels groupés, retour prévu dépassé, remise de la voiture, contrat signé', () => {
    const h = lateHistory({
      events: [
        ev('rental_reminder_call', '2026-12-12T02:01:00Z'), ev('rental_call_result', '2026-12-12T02:02:00Z', 'Imad', 'no_answer'),
        ev('rental_reminder_call', '2026-12-12T02:05:00Z'), ev('rental_call_result', '2026-12-12T02:06:00Z', 'Imad', 'no_answer'),
        ev('rental_late_message', '2026-12-12T03:00:00Z'),
      ],
      dueAt: '2026-10-14T17:00:00Z', departedAt: '2026-10-12T08:04:00Z', km: 150, fuel: 'full', contractSignedAt: '2026-10-11T18:40:00Z',
      authors: [{ action: 'rental_started', at: '2026-10-12T08:04:30Z', firstName: 'Imad' }],
    });
    expect(h.map((x) => x.key)).toEqual(['messageSent', 'callsResult', 'overdue', 'departed', 'contractSigned']);
    expect(h[1]).toMatchObject({ endAt: '2026-12-12T02:05:00Z', params: { count: 2, result: 'no_answer' }, by: 'Imad' });
    expect(h[2].by).toBeNull();
    expect(h[3]).toMatchObject({ by: 'Imad', params: { km: 150, fuel: 'full' } });
  });
});
