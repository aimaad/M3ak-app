declare const __dirname: string;
declare function require(name: string): any;
const fs = require('node:fs');
const path = require('node:path');

const functions = path.resolve(__dirname, '../../../../supabase/functions');
const read = (file: string): string => fs.readFileSync(path.join(functions, file), 'utf8');

describe('durée de validité des liens envoyés au client', () => {
  it('48 heures, définie à un seul endroit', () => {
    expect(read('_shared/inspection-server.ts')).toContain('export const SHARE_LINK_SECONDS = 48 * 60 * 60;');
  });
  it('le lien du contrat et celui du rapport de retour utilisent cette durée (plus 7 jours)', () => {
    for (const file of ['contract-link/index.ts', 'settlement-report-link/index.ts', 'document-link/index.ts']) {
      const source = read(file);
      expect(source).toContain('SHARE_LINK_SECONDS');
      expect(source).not.toMatch(/7 \* 24|SEVEN_DAYS/);
      expect(source.match(/createSignedUrl\(path, SHARE_LINK_SECONDS\)/g)).toHaveLength(1);
    }
  });
  it('les messages WhatsApp annoncent 48 heures (français et arabe)', () => {
    const fr = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../i18n/locales/fr.json'), 'utf8'));
    const ar = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../i18n/locales/ar.json'), 'utf8'));
    expect(fr.retour.report.whatsapp).toContain('48 heures');
    expect(ar.retour.report.whatsapp).toContain('48 ساعة');
    expect(JSON.stringify(fr)).not.toMatch(/Lien valable 7 jours/);
    expect(JSON.stringify(ar)).not.toMatch(/الرابط صالح 7 أيام/);
  });
});
