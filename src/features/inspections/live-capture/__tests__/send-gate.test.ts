import { canContinue, sendGate } from '../send-gate';

describe('passage à la page suivante : seulement quand tout est envoyé', () => {
  it('tout est envoyé : on continue', () => {
    expect(sendGate({ pending: 0, blocked: 0, online: true })).toBe('ready');
    expect(canContinue('ready')).toBe(true);
  });
  it('photos en route : on attend', () => {
    expect(sendGate({ pending: 3, blocked: 0, online: true })).toBe('sending');
    expect(canContinue('sending')).toBe(false);
  });
  it('photos bloquées avec réseau : il faut réessayer', () => {
    expect(sendGate({ pending: 2, blocked: 1, online: true })).toBe('blocked');
    expect(canContinue('blocked')).toBe(false);
  });
  it('sans réseau : on peut continuer (envoi au retour du réseau)', () => {
    expect(sendGate({ pending: 4, blocked: 0, online: false })).toBe('offline');
    expect(sendGate({ pending: 0, blocked: 1, online: false })).toBe('offline');
    expect(canContinue('offline')).toBe(true);
  });
  it('réseau inconnu : traité comme en ligne', () => {
    expect(sendGate({ pending: 1, blocked: 0, online: undefined })).toBe('sending');
  });
  it('rien en attente, même sans réseau : prêt', () => {
    expect(sendGate({ pending: 0, blocked: 0, online: false })).toBe('ready');
  });
});
