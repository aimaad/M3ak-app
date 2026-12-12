import ar from '@/i18n/locales/ar.json';
import fr from '@/i18n/locales/fr.json';

import { notificationRoute, notificationView, timeAgo } from '../render';

type Dict = Record<string, unknown>;

/** Mini i18n : clés pointées + {{variables}}, renvoie la clé si elle n'existe pas (comme i18next). */
function makeT(dict: Dict) {
  return (key: string, options: Record<string, unknown> = {}) => {
    const value = key.split('.').reduce<unknown>((node, part) => (node as Dict | undefined)?.[part], dict);
    if (typeof value !== 'string') return key;
    return value.replace(/\{\{(\w+)\}\}/g, (_, name: string) => (options[name] == null ? '' : String(options[name])));
  };
}

const tFr = makeT(fr);
const tAr = makeT(ar);
const params = { customer: 'Karim Alami', phone: '0661000001', vehicle: 'Dacia Logan', plate: '1-A-1' };

describe('notificationView', () => {
  it('écrit le rappel de retour avec le client, la voiture et le numéro à appeler', () => {
    const view = notificationView({ kind: 'return_tomorrow', params }, tFr, 'fr');
    expect(view.title).toBe('Retour prévu demain');
    expect(view.body).toContain('Karim Alami');
    expect(view.body).toContain('Dacia Logan');
    expect(view.phone).toBe('0661000001');
  });
  it('fonctionne aussi en arabe', () => {
    const view = notificationView({ kind: 'return_tomorrow', params }, tAr, 'ar');
    expect(view.body).toContain('Karim Alami');
    expect(view.title).not.toBe('notifications.kinds.return_tomorrow.title');
  });
  it('ne mentionne la filiale que si elle existe', () => {
    expect(notificationView({ kind: 'rental_created', params: { ...params, branch: 'Casa' } }, tFr, 'fr').branch).toBe('Casa');
    expect(notificationView({ kind: 'rental_created', params }, tFr, 'fr').branch).toBeNull();
  });
  it('remplace une valeur manquante par « — » et ne montre jamais une clé brute', () => {
    const view = notificationView({ kind: 'return_late', params: {} }, tFr, 'fr');
    expect(view.body).toContain('—');
    expect(view.body).not.toMatch(/notifications\.|\{\{/);
    expect(view.phone).toBeNull();
  });
  it('type inconnu : texte neutre', () => {
    expect(notificationView({ kind: 'inconnu', params: {} }, tFr, 'fr').body).toBe('Vous avez une nouvelle notification.');
  });
  it("traduit le type d'entretien", () => {
    const view = notificationView({ kind: 'maintenance_due', params: { vehicle: 'Dacia Logan', plate: '1-A-1', maintenance: 'vidange', date: '2030-06-12' } }, tFr, 'fr');
    expect(view.body).toContain('la vidange');
  });
  it('remise d’un véhicule à régulariser : dit ce qui est expiré, en français et en arabe', () => {
    const params = { vehicle: 'Dacia Logan', plate: '1-A-1', customer: 'Karim Alami', kinds: 'assurance,visite_technique' };
    const view = notificationView({ kind: 'noncompliant_handover', params }, tFr, 'fr');
    expect(view.body).toContain("l'assurance, la visite technique");
    expect(view.body).toContain('Karim Alami');
    expect(view.body).not.toMatch(/[{}]|undefined/);
    expect(notificationView({ kind: 'noncompliant_handover', params }, tAr, 'ar').body).toContain('الفحص التقني');
  });
  it('assurance non couverte aujourd’hui : texte complet fr et ar', () => {
    const params = { vehicle: 'Dacia Logan', plate: '1-A-1', maintenance: 'assurance', date: '2028-11-16' };
    const view = notificationView({ kind: 'compliance_uncovered', params }, tFr, 'fr');
    expect(view.title).toBe('Assurance non couverte');
    expect(view.body).toContain("l'assurance ne couvre pas");
    expect(view.body).not.toMatch(/[{}]|undefined/);
    expect(notificationView({ kind: 'compliance_uncovered', params }, tAr, 'ar').body).toContain('التأمين');
  });
  it('chaque type de notification existe en français et en arabe', () => {
    const kinds = Object.keys((fr as unknown as { notifications: { kinds: Dict } }).notifications.kinds);
    expect(kinds.length).toBeGreaterThan(15);
    expect(Object.keys((ar as unknown as { notifications: { kinds: Dict } }).notifications.kinds).sort()).toEqual([...kinds].sort());
  });
});

describe('notificationRoute', () => {
  it('ouvre la location, le contrat, le véhicule ou le client concerné', () => {
    expect(notificationRoute('rental', 'r1')).toEqual({ pathname: '/locations/[id]', params: { id: 'r1' } });
    expect(notificationRoute('contract', null)).toEqual({ pathname: '/locations', params: { tile: 'venir' } });
    expect(notificationRoute('contract', 'c1')).toEqual({ pathname: '/contrats/[id]', params: { id: 'c1' } });
    expect(notificationRoute('vehicle', 'v1')).toEqual({ pathname: '/flotte/[id]', params: { id: 'v1' } });
    expect(notificationRoute('customer', 'u1')).toEqual({ pathname: '/clients/[id]', params: { id: 'u1' } });
  });
  it('sans identifiant, ouvre la liste ; sans lien, rien', () => {
    expect(notificationRoute('rental', null)).toEqual({ pathname: '/locations' });
    expect(notificationRoute(null, null)).toBeNull();
  });
});

describe('timeAgo', () => {
  const now = new Date('2030-06-10T12:00:00Z');
  it('minutes, heures puis jours', () => {
    expect(timeAgo('2030-06-10T11:59:40Z', now, tFr)).toBe("À l'instant");
    expect(timeAgo('2030-06-10T11:30:00Z', now, tFr)).toBe('Il y a 30 min');
    expect(timeAgo('2030-06-10T09:00:00Z', now, tFr)).toBe('Il y a 3 h');
    expect(timeAgo('2030-06-08T12:00:00Z', now, tFr)).toBe('Il y a 2 j');
  });
  it('rappels des obligations : écrits dans l’application, la vignette est traduite, ils ouvrent la fiche du véhicule', () => {
    for (const [t, language] of [[tFr, 'fr'], [tAr, 'ar']] as const) {
      for (const kind of ['compliance_due', 'compliance_expired']) {
        const view = notificationView({ kind, params: { vehicle: 'Dacia Logan', plate: '1-A-1', maintenance: 'vignette', date: '2030-01-31' } }, t, language);
        expect(view.title).not.toBe('notifications.kinds.' + kind + '.title');
        expect(view.body).not.toMatch(/[{}—]/);
      }
    }
    expect(notificationView({ kind: 'compliance_due', params: { vehicle: 'Dacia Logan', plate: '1-A-1', maintenance: 'vignette', date: '2030-01-31' } }, tFr, 'fr').body).toContain('la vignette');
    expect(notificationRoute('vehicle', 'v1')).toEqual({ pathname: '/flotte/[id]', params: { id: 'v1' } });
  });
});

describe('notifications d’entretien : veille, jour même, kilométrage, suivi', () => {
  const t = (key: string, options?: Record<string, unknown>) => {
    const fr = require('@/i18n/locales/fr.json') as Record<string, unknown>;
    const text = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], fr) as string | undefined;
    return text === undefined ? key : text.replace(/\{\{(\w+)\}\}/g, (_, name) => String(options?.[name] ?? ''));
  };
  const params = { maintenance: 'vidange', vehicle: 'Dacia Logan', plate: '1-A-1', date: '2026-11-16', km: 50000, left: 400 };

  it('chaque type est écrit, sans variable vide', () => {
    for (const kind of ['maintenance_eve', 'maintenance_today', 'maintenance_km_soon', 'maintenance_km_reached', 'maintenance_followup']) {
      const view = notificationView({ kind, params }, t, 'fr');
      expect(view.title).not.toContain('notifications.');
      expect(view.body).not.toMatch(/[{}—]/);
    }
  });

  it('suivi : « Avez-vous fait la vidange … ? »', () => {
    expect(notificationView({ kind: 'maintenance_followup', params }, t, 'fr').body).toContain('Avez-vous fait la vidange de Dacia Logan');
  });

  it('kilométrage bientôt : il reste N km', () => {
    expect(notificationView({ kind: 'maintenance_km_soon', params }, t, 'fr').body).toContain('il reste 400 km');
  });

  it('toucher une notification d’entretien ouvre l’écran de réponse de CET entretien', () => {
    expect(notificationRoute('maintenance', 'm1')).toEqual({ pathname: '/maintenance/[id]/suivi', params: { id: 'm1' } });
    expect(notificationRoute('maintenance', null)).toEqual({ pathname: '/maintenance' });
  });
});

describe('entretien « Autre » nommé dans les notifications', () => {
  const t = (key: string, options?: Record<string, unknown>) => {
    const fr = require('@/i18n/locales/fr.json') as Record<string, unknown>;
    const text = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], fr) as string | undefined;
    return text === undefined ? key : text.replace(/\{\{(\w+)\}\}/g, (_, name) => String(options?.[name] ?? ''));
  };
  it('le nom est dit dans la phrase', () => {
    const view = notificationView({ kind: 'maintenance_followup', params: { maintenance: 'autre', label: 'Courroie de distribution', vehicle: 'Dacia Logan', plate: '1-A-1' } }, t, 'fr');
    expect(view.body).toContain('l\'entretien « Courroie de distribution »');
  });
  it('sans nom : « l’entretien »', () => {
    const view = notificationView({ kind: 'maintenance_followup', params: { maintenance: 'autre', label: null, vehicle: 'Dacia Logan', plate: '1-A-1' } }, t, 'fr');
    expect(view.body).toContain('Avez-vous fait l\'entretien de Dacia Logan');
  });
});

describe('notifications de planification', () => {
  const t = (key: string, options?: Record<string, unknown>) => {
    const fr = require('@/i18n/locales/fr.json') as Record<string, unknown>;
    const text = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], fr) as string | undefined;
    return text === undefined ? key : text.replace(/\{\{(\w+)\}\}/g, (_, name) => String(options?.[name] ?? ''));
  };
  const params = { maintenance: 'vidange', vehicle: 'Dacia Logan', plate: '1-A-1', customer: 'Karim Alami', date: '2030-12-21', time: '10:00' };
  it('rappels et conflit : l’heure et le client sont dits', () => {
    for (const kind of ['maintenance_planned_eve', 'maintenance_planned_today', 'maintenance_conflict']) {
      expect(notificationView({ kind, params }, t, 'fr').body).not.toMatch(/[{}—]/);
    }
    expect(notificationView({ kind: 'maintenance_planned_eve', params }, t, 'fr').body).toContain('à 10:00');
    expect(notificationView({ kind: 'maintenance_conflict', params }, t, 'fr').body).toContain('Karim Alami');
  });
});

describe('notifications sans montant (destinataire sans le droit de voir les montants)', () => {
  const base = { customer: 'Karim Alami', vehicle: 'Dacia Logan', plate: '1-A-1', count: 2, name: 'Ahmed' };
  it.each(['payment_received', 'deposit_retained', 'settlement_validated', 'settlement_validated_clean'])('%s : texte sans montant quand `amount` est absent (fr et ar)', (kind) => {
    for (const [t, lang] of [[tFr, 'fr'], [tAr, 'ar']] as const) {
      const body = notificationView({ kind, params: base } as never, t, lang).body;
      expect(body).not.toMatch(/MAD|درهم|—/);
      expect(body).toContain('Karim Alami');
    }
  });
  it('avec le montant, le texte habituel est conservé', () => {
    expect(notificationView({ kind: 'payment_received', params: { ...base, amount: 300 } } as never, tFr, 'fr').body).toBe('300 MAD de Karim Alami (Dacia Logan).');
  });
});
