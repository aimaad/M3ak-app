import {
  buildOwnerCodeEmail,
  escapeHtml,
  formatOwnerCode,
  isValidMailAddress,
  isValidOwnerCode,
} from '../../../../supabase/functions/_shared/owner-code-email';

describe('e-mail du code propriétaire', () => {
  it('met le code en forme ABCD-EFGH-JK23', () => {
    expect(formatOwnerCode('abcdefghjk23')).toBe('ABCD-EFGH-JK23');
    expect(formatOwnerCode('ABCD-EFGH-JK23')).toBe('ABCD-EFGH-JK23');
  });

  it('accepte seulement un code de 12 caractères et une adresse e-mail valide', () => {
    expect(isValidOwnerCode('ABCD-EFGH-JK23')).toBe(true);
    expect(isValidOwnerCode('ABCD-EFGH')).toBe(false);
    expect(isValidOwnerCode(undefined)).toBe(false);
    expect(isValidMailAddress('client@exemple.ma')).toBe(true);
    expect(isValidMailAddress('pas-un-email')).toBe(false);
    expect(isValidMailAddress('a@b.c\nBcc: x@y.z')).toBe(false);
  });

  it('contient le code, l’adresse, l’agence, en français et en arabe', () => {
    const mail = buildOwnerCodeEmail({ to: 'client@exemple.ma', agencyName: 'Atlas Cars', code: 'abcdefghjk23', prenom: 'Sara' });
    expect(mail.subject).toBe('Votre acces BIBIP : code proprietaire');
    for (const body of [mail.text, mail.html]) {
      expect(body).toContain('ABCD-EFGH-JK23');
      expect(body).toContain('client@exemple.ma');
      expect(body).toContain('Atlas Cars');
    }
    expect(mail.text).toContain('Bonjour Sara,');
    expect(mail.html).toContain('dir="rtl"');
    expect(mail.text).toContain('رمز المالك');
  });

  it('protège le HTML contre les noms piégés', () => {
    const mail = buildOwnerCodeEmail({ to: 'a@b.ma', agencyName: '<script>alert(1)</script>', code: 'ABCDEFGHJK23', prenom: '<b>x</b>' });
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).not.toContain('<b>x</b>');
    expect(escapeHtml('<&>"\'')).toBe('&lt;&amp;&gt;&quot;&#39;');
  });
});
