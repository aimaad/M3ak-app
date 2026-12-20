import { dayAvailability } from '../day-availability';
import { customerBadge, recentCustomerIds } from '../customer-badges';
import { confirmationMessage, messageLanguage, whatsappLink } from '../confirmation-message';
import { canSaveAsPending, datesProblem, depositAmount, departureHourFrom, displayTotal, initialDraft, localTime, percentAmount, placeFor, quickRange } from '../draft';
import { licenceExpiresDuring, licenceStatus } from '../licence';
import { recommendVehicle } from '../recommend';

const car = (id: string, extra: object = {}) => ({ id, statut: 'disponible', archivedAt: null, categorie: 'economique', kilometrage: 1000, ...extra });
const rental = (id: string, vehicleId: string, from: string, to: string, statut = 'confirmee') => ({ id, vehicleId, statut, dateDebutPrevue: `${from}T09:00:00`, dateFinPrevue: `${to}T18:00:00` }) as never;

describe('disponibilités par jour', () => {
  const fleet = [car('a'), car('b'), car('c'), car('d')];

  it('compte les voitures libres jour par jour', () => {
    const result = dayAvailability(fleet, [rental('r1', 'a', '2030-06-10', '2030-06-12')], '2030-06-09', '2030-06-13');
    expect(result['2030-06-09'].free).toBe(4);
    expect(result['2030-06-10'].free).toBe(3);
    expect(result['2030-06-12'].free).toBe(3);
    expect(result['2030-06-13'].free).toBe(4);
  });

  it('jaune quand il reste 1 ou 2 voitures, rouge quand il n\'en reste aucune', () => {
    const rentals = [rental('1', 'a', '2030-06-10', '2030-06-11'), rental('2', 'b', '2030-06-10', '2030-06-11'), rental('3', 'c', '2030-06-11', '2030-06-11'), rental('4', 'd', '2030-06-11', '2030-06-11')];
    const result = dayAvailability(fleet, rentals, '2030-06-09', '2030-06-12');
    expect(result['2030-06-09'].level).toBe('ok');
    expect(result['2030-06-10'].level).toBe('few');
    expect(result['2030-06-11']).toEqual({ free: 0, level: 'full' });
  });

  it('ignore les locations annulées et les voitures en maintenance, archivées ou indisponibles', () => {
    const vehicles = [car('a'), car('b', { statut: 'maintenance' }), car('c', { archivedAt: '2030-01-01' }), car('d', { statut: 'indisponible' })];
    const result = dayAvailability(vehicles, [rental('1', 'a', '2030-06-10', '2030-06-10', 'annulee')], '2030-06-10', '2030-06-10');
    expect(result['2030-06-10']).toEqual({ free: 1, level: 'few' });
  });

  it('une même voiture réservée deux fois le même jour ne compte qu\'une fois', () => {
    const rentals = [rental('1', 'a', '2030-06-10', '2030-06-10'), rental('2', 'a', '2030-06-10', '2030-06-11')];
    expect(dayAvailability(fleet, rentals, '2030-06-10', '2030-06-10')['2030-06-10'].free).toBe(3);
  });

  it('une réservation qui commence avant la fenêtre bloque le début de la fenêtre', () => {
    const result = dayAvailability(fleet, [rental('1', 'a', '2030-05-30', '2030-06-02')], '2030-06-01', '2030-06-03');
    expect(result['2030-06-01'].free).toBe(3);
    expect(result['2030-06-02'].free).toBe(3);
    expect(result['2030-06-03'].free).toBe(4);
  });

  it('un parc sans voiture louable est complet', () => {
    expect(dayAvailability([car('a', { statut: 'maintenance' })], [], '2030-06-10', '2030-06-10')['2030-06-10']).toEqual({ free: 0, level: 'full' });
  });
});

describe('voiture conseillée', () => {
  const now = new Date('2030-06-15T12:00:00');
  const fleet = [car('eco1'), car('eco2'), car('suv1', { categorie: 'suv' }), car('suv2', { categorie: 'suv' })];

  it("prend la moins louée ce mois dans la catégorie la plus demandée", () => {
    const history = [rental('1', 'eco1', '2030-06-01', '2030-06-05'), rental('2', 'eco2', '2030-06-02', '2030-06-03'), rental('3', 'eco1', '2030-05-20', '2030-05-25')];
    expect(recommendVehicle(fleet, history, fleet, now)).toEqual({ vehicleId: 'eco2', scope: 'category' });
  });

  it('pas de conseil quand une seule voiture est libre', () => {
    expect(recommendVehicle([fleet[0]], [], fleet, now)).toBeNull();
  });

  it('sans historique : la moins kilométrée', () => {
    const cars = [car('a', { kilometrage: 90000 }), car('b', { kilometrage: 20000 })];
    expect(recommendVehicle(cars, [], cars, now)?.vehicleId).toBe('b');
  });

  it('les locations annulées ne comptent pas', () => {
    const cars = [car('a'), car('b')];
    const history = [rental('1', 'a', '2030-06-01', '2030-06-10', 'annulee'), rental('2', 'b', '2030-06-01', '2030-06-03')];
    expect(recommendVehicle(cars, history, cars, now)?.vehicleId).toBe('a');
  });
});

describe('permis', () => {
  it("valide, expiré ou à vérifier", () => {
    expect(licenceStatus([{ type: 'permis', expiresAt: '2031-05-01' }], '2030-06-10')).toEqual({ status: 'valid', expiresAt: '2031-05-01' });
    expect(licenceStatus([{ type: 'permis', expiresAt: '2030-06-09' }], '2030-06-10')).toEqual({ status: 'expired', expiresAt: '2030-06-09' });
    expect(licenceStatus([], '2030-06-10')).toEqual({ status: 'unknown' });
    expect(licenceStatus([{ type: 'permis', expiresAt: null }, { type: 'cin', expiresAt: '2040-01-01' }], '2030-06-10')).toEqual({ status: 'unknown' });
  });

  it('un permis qui expire le jour du départ est encore valide', () => {
    expect(licenceStatus([{ type: 'permis', expiresAt: '2030-06-10' }], '2030-06-10').status).toBe('valid');
  });

  it('plusieurs permis : le plus récent compte', () => {
    expect(licenceStatus([{ type: 'permis', expiresAt: '2020-01-01' }, { type: 'permis', expiresAt: '2035-01-01' }], '2030-06-10').status).toBe('valid');
  });

  it('prévient quand le permis expire pendant la location', () => {
    const status = licenceStatus([{ type: 'permis', expiresAt: '2030-06-12' }], '2030-06-10');
    expect(licenceExpiresDuring(status, '2030-06-10', '2030-06-15')).toBe(true);
    expect(licenceExpiresDuring(status, '2030-06-10', '2030-06-11')).toBe(false);
  });
});

describe('pastilles des clients', () => {
  const valid = { documents: [{ type: 'permis' as const, expiresAt: '2035-01-01' }] };
  const done = (n: number) => Array.from({ length: n }, () => ({ statut: 'terminee' as const }));

  it('Nouveau pour 0 ou 1 location, « 2 locations » pour 2, Fidèle à partir de 3', () => {
    expect(customerBadge(valid, done(0), '2030-06-10')).toEqual({ kind: 'new' });
    expect(customerBadge(valid, done(1), '2030-06-10')).toEqual({ kind: 'new' });
    expect(customerBadge(valid, done(2), '2030-06-10')).toEqual({ kind: 'rentals', count: 2 });
    expect(customerBadge(valid, done(3), '2030-06-10')).toEqual({ kind: 'loyal' });
    expect(customerBadge(valid, done(9), '2030-06-10')).toEqual({ kind: 'loyal' });
  });

  it("permis expiré passe avant tout, puis permis à vérifier", () => {
    expect(customerBadge({ documents: [{ type: 'permis', expiresAt: '2030-01-01' }] }, done(5), '2030-06-10')).toEqual({ kind: 'licence_expired' });
    expect(customerBadge({ documents: [] }, done(5), '2030-06-10')).toEqual({ kind: 'licence_unknown' });
  });

  it('seules les locations terminées comptent', () => {
    expect(customerBadge(valid, [{ statut: 'annulee' }, { statut: 'en_cours' }, { statut: 'terminee' }, { statut: 'terminee' }], '2030-06-10')).toEqual({ kind: 'rentals', count: 2 });
  });

  it('les 5 derniers clients, sans doublon ni location annulée', () => {
    const rentals = [
      { customerId: 'a', statut: 'terminee', createdAt: '2030-01-01' },
      { customerId: 'b', statut: 'terminee', createdAt: '2030-01-02' },
      { customerId: 'a', statut: 'confirmee', createdAt: '2030-01-03' },
      { customerId: 'c', statut: 'annulee', createdAt: '2030-01-04' },
      { customerId: 'd', statut: 'terminee', createdAt: '2030-01-05' },
    ] as never[];
    expect(recentCustomerIds(rentals, 5)).toEqual(['d', 'a', 'b']);
    expect(recentCustomerIds(rentals, 2)).toEqual(['d', 'a']);
  });
});

describe('brouillon de réservation', () => {
  const today = new Date(2030, 5, 12, 10, 0); // mercredi 12 juin 2030

  it('raccourcis de dates', () => {
    expect(quickRange('today', today)).toEqual({ start: '2030-06-12', end: '2030-06-13' });
    expect(quickRange('tomorrow', today)).toEqual({ start: '2030-06-13', end: '2030-06-14' });
    expect(quickRange('weekend', today)).toEqual({ start: '2030-06-15', end: '2030-06-17' });
    expect(quickRange('week', today)).toEqual({ start: '2030-06-13', end: '2030-06-20' });
    expect(quickRange('month', today)).toEqual({ start: '2030-06-13', end: '2030-07-13' });
  });

  it('le week-end commence aujourd\'hui quand on est déjà samedi ou dimanche', () => {
    expect(quickRange('weekend', new Date(2030, 5, 15)).start).toBe('2030-06-15');
    expect(quickRange('weekend', new Date(2030, 5, 16)).start).toBe('2030-06-16');
  });

  it('le brouillon démarre sur « demain », ou sur la date venue de l\'accueil', () => {
    expect(initialDraft({}, today)).toMatchObject({ start: '2030-06-13', end: '2030-06-14', quick: 'tomorrow', heureDepart: '09:00', heureRetour: '18:00', caution: 2000, acompteRatio: 0 });
    expect(initialDraft({ date: '2030-07-01' }, today)).toMatchObject({ start: '2030-07-01', end: null, quick: null });
    expect(initialDraft({ date: 'nimporte quoi' }, today).quick).toBe('tomorrow');
  });

  it('problèmes de dates', () => {
    const base = { heureDepart: '09:00', heureRetour: '18:00' };
    expect(datesProblem({ ...base, start: null, end: null })).toBe('pick_start');
    expect(datesProblem({ ...base, start: '2030-06-12', end: null })).toBe('pick_end');
    expect(datesProblem({ ...base, start: '2030-06-12', end: '2030-06-12' })).toBeNull();
    expect(datesProblem({ start: '2030-06-12', end: '2030-06-12', heureDepart: '18:00', heureRetour: '09:00' })).toBe('order');
    expect(datesProblem({ ...base, start: '2030-06-12', end: '2030-06-14' })).toBeNull();
  });

  it('remise en pourcentage, acompte arrondi à 10 et total jamais négatif', () => {
    expect(percentAmount(1000, 10)).toBe(100);
    expect(percentAmount(333, 10)).toBe(33);
    expect(depositAmount(900, 0.3)).toBe(270);
    expect(depositAmount(1000, 0.5)).toBe(500);
    expect(depositAmount(850, 0.3)).toBe(260);
    expect(depositAmount(900, 0)).toBe(0);
    expect(depositAmount(900, 1)).toBe(900);
    expect(displayTotal(1000, { remise: { montant: 100, libelle: 'Fidèle' }, frais: { montant: 50, libelle: 'Siège bébé' } })).toBe(950);
    expect(displayTotal(100, { remise: { montant: 500, libelle: '' }, frais: null })).toBe(0);
  });

  it("« en attente » n'est proposé que si dates, voiture et client sont choisis", () => {
    const ok = { start: '2030-06-12', end: '2030-06-14', heureDepart: '09:00', heureRetour: '18:00', vehicleId: 'v', customerId: 'c' };
    expect(canSaveAsPending(ok)).toBe(true);
    expect(canSaveAsPending({ ...ok, vehicleId: null })).toBe(false);
    expect(canSaveAsPending({ ...ok, customerId: null })).toBe(false);
    expect(canSaveAsPending({ ...ok, end: null })).toBe(false);
  });

  it("l'adresse de livraison sert pour la remise et le retour", () => {
    expect(placeFor({ delivery: false, adresse: 'Rue 1' })).toBeNull();
    expect(placeFor({ delivery: true, adresse: '  ' })).toBeNull();
    expect(placeFor({ delivery: true, adresse: ' Rue 1 ' })).toBe('Rue 1');
  });
});

describe('message de confirmation', () => {
  const t = (key: string, options?: Record<string, unknown>) => `${key}${options ? JSON.stringify(options) : ''}`;
  const input = { agencyName: 'Atlas', customerName: 'Fouad', numero: 'RES-2030-00001', vehicleName: 'Dacia Sandero', plateNumber: '5002', start: '2030-06-12T09:00:00', end: '2030-06-13T18:00:00', place: null, pending: false, locale: 'fr', t };

  it('ne contient aucun montant et écrit la plaque comme un numéro seul', () => {
    const message = confirmationMessage(input);
    expect(message).toContain('"plate":"5002"');
    expect(message).not.toMatch(/MAD|د\.م|\|/);
    expect(message).not.toContain('place');
  });

  it('mentionne le lieu pour une livraison et le statut en attente', () => {
    const message = confirmationMessage({ ...input, place: 'Rue 1', pending: true });
    expect(message).toContain('whatsapp.place');
    expect(message).toContain('whatsapp.pending');
    expect(message).not.toContain('whatsapp.confirmed');
  });

  it('lien WhatsApp avec le numéro du client, ou sans numéro', () => {
    expect(whatsappLink('06 12 34 56 78', 'Bonjour')).toBe('https://wa.me/212612345678?text=Bonjour');
    expect(whatsappLink(null, 'a b')).toBe('https://wa.me/?text=a%20b');
  });

  it('langue du message : celle du client', () => {
    expect(messageLanguage('darija', 'fr')).toBe('ar');
    expect(messageLanguage('ar', 'fr')).toBe('ar');
    expect(messageLanguage('fr', 'ar')).toBe('fr');
    expect(messageLanguage(null, 'ar')).toBe('ar');
    expect(messageLanguage(undefined, 'fr')).toBe('fr');
  });
});

describe('réservations en attente oubliées', () => {
  const now = new Date('2030-06-15T12:00:00Z');
  const rental = (statut: string, hoursAgo: number, acomptePaye = 0) => ({ statut, createdAt: new Date(now.getTime() - hoursAgo * 3_600_000).toISOString(), acomptePaye }) as never;
  const { pendingAge } = jest.requireActual('../pending');

  it('ne concerne que les réservations en attente', () => {
    expect(pendingAge(rental('confirmee', 30), now)).toBeNull();
    expect(pendingAge(rental('annulee', 30), now)).toBeNull();
  });

  it("signale « à finaliser » à partir de 2 h et compte les heures avant l'annulation automatique", () => {
    expect(pendingAge(rental('en_attente_confirmation', 1), now)).toEqual({ hours: 1, stale: false, releaseInHours: null });
    expect(pendingAge(rental('en_attente_confirmation', 5), now)).toEqual({ hours: 5, stale: true, releaseInHours: null });
    expect(pendingAge(rental('en_attente_confirmation', 40), now)?.releaseInHours).toBeNull(); // annulation automatique désactivée (non validée)
  });

  it("avec un acompte déjà encaissé, aucune annulation automatique n'est annoncée", () => {
    expect(pendingAge(rental('en_attente_confirmation', 5, 100), now)).toEqual({ hours: 5, stale: true, releaseInHours: null });
  });

  it('date de création absente ou invalide : rien à afficher', () => {
    expect(pendingAge({ statut: 'en_attente_confirmation', createdAt: undefined as never, acomptePaye: 0 }, now)).toBeNull();
    expect(pendingAge({ statut: 'en_attente_confirmation', createdAt: 'xx', acomptePaye: 0 }, now)).toBeNull();
  });
});

describe('glisser pour choisir les jours', () => {
  // Novembre 2026 : le 1er est un dimanche (colonne 7), le calendrier commence le lundi.
  const { dayAtPoint, dragRange } = jest.requireActual('../calendar-geometry');
  const W = 700; // 100 px par colonne

  it('retrouve le jour sous le doigt (de gauche à droite)', () => {
    expect(dayAtPoint('2026-11-01', 650, 10, W, false)).toBe('2026-11-01'); // dimanche, 1re ligne
    expect(dayAtPoint('2026-11-01', 50, 50, W, false)).toBe('2026-11-02'); // lundi, 2e ligne
    expect(dayAtPoint('2026-11-01', 150, 130, W, false)).toBe('2026-11-17'); // mardi, 4e ligne (40 px par ligne)
  });

  it("en arabe, le lundi est à droite : les colonnes s'inversent", () => {
    expect(dayAtPoint('2026-11-01', 50, 10, W, true)).toBe('2026-11-01');
    expect(dayAtPoint('2026-11-01', 650, 50, W, true)).toBe('2026-11-02');
  });

  it('hors du mois ou hors de la grille : aucun jour', () => {
    expect(dayAtPoint('2026-11-01', 50, 10, W, false)).toBeNull(); // case vide avant le 1er
    expect(dayAtPoint('2026-11-01', 150, 240, W, false)).toBeNull(); // après le 30
    expect(dayAtPoint('2026-11-01', -5, 10, W, false)).toBeNull();
    expect(dayAtPoint('2026-11-01', 710, 10, W, false)).toBeNull();
    expect(dayAtPoint('2026-11-01', 10, 10, 0, false)).toBeNull();
  });

  it('la plage va du premier jour touché au jour actuel, dans les deux sens, sans jamais remonter avant aujourd’hui', () => {
    expect(dragRange('2026-11-10', '2026-11-14', '2026-11-05')).toEqual({ start: '2026-11-10', end: '2026-11-14' });
    expect(dragRange('2026-11-14', '2026-11-10', '2026-11-05')).toEqual({ start: '2026-11-10', end: '2026-11-14' });
    expect(dragRange('2026-11-10', '2026-11-02', '2026-11-05')).toEqual({ start: '2026-11-05', end: '2026-11-10' });
    expect(dragRange('2026-11-10', '2026-11-10', '2026-11-05')).toEqual({ start: '2026-11-10', end: '2026-11-10' });
  });
});

describe('autre voiture pour un client en retard : valeurs reprises', () => {
  it('heure de départ = première heure de la liste non passée', () => {
    expect(departureHourFrom(new Date(2032, 0, 10, 8, 30))).toBe('09:00');
    expect(departureHourFrom(new Date(2032, 0, 10, 12, 5))).toBe('14:00');
    expect(departureHourFrom(new Date(2032, 0, 10, 21, 0))).toBe('18:00');
  });
  it('heure locale d\'un instant', () => {
    expect(localTime(new Date(2032, 0, 10, 7, 5).toISOString())).toBe('07:05');
  });
});
