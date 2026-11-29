import { sendGate } from '../send-gate';

describe('état de l\'envoi des photos (jamais bloquant)', () => {
  it('tout est envoyé', () => { expect(sendGate({ pending: 0, blocked: 0, online: true })).toBe('ready'); });
  it('photos qui partent en arrière-plan', () => { expect(sendGate({ pending: 3, blocked: 0, online: true })).toBe('sending'); });
  it('photos bloquées avec réseau : réessayer', () => { expect(sendGate({ pending: 2, blocked: 1, online: true })).toBe('blocked'); });
  it('sans réseau : les photos partiront au retour du réseau', () => {
    expect(sendGate({ pending: 4, blocked: 0, online: false })).toBe('offline');
    expect(sendGate({ pending: 0, blocked: 1, online: false })).toBe('offline');
  });
  it('réseau inconnu : traité comme en ligne', () => { expect(sendGate({ pending: 1, blocked: 0, online: undefined })).toBe('sending'); });
  it('rien en attente, même sans réseau : prêt', () => { expect(sendGate({ pending: 0, blocked: 0, online: false })).toBe('ready'); });
});
