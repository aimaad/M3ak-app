// M3ak — contenu de l'e-mail « code propriétaire » (français + arabe). Pur : aucun accès réseau, testable.

export type OwnerCodeMail = { to: string; agencyName: string; code: string; prenom?: string };

export const OWNER_CODE_VALIDITY_DAYS = 30;

export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** « abcdefghjk23 » → « ABCD-EFGH-JK23 ». */
export function formatOwnerCode(code: string): string {
  return code.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12).replace(/(.{4})(?=.)/g, '$1-');
}

export function isValidOwnerCode(code: unknown): code is string {
  return typeof code === 'string' && code.replace(/[^A-Za-z0-9]/g, '').length === 12;
}

export function isValidMailAddress(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 && /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(value.trim());
}

export function buildOwnerCodeEmail(input: OwnerCodeMail): { subject: string; text: string; html: string } {
  const code = formatOwnerCode(input.code);
  const agency = input.agencyName.trim().slice(0, 120);
  const email = input.to.trim();
  const prenom = (input.prenom ?? '').trim().slice(0, 60);
  // Objet sans accent ni arabe (compatibilité des messageries).
  const subject = 'Votre acces BIBIP : code proprietaire';

  const greeting = prenom ? `Bonjour ${prenom},` : 'Bonjour,';
  const text = [
    greeting,
    '',
    `Votre agence « ${agency} » est prête sur BIBIP.`,
    '',
    `Votre code propriétaire : ${code}`,
    '',
    'Pour commencer :',
    "1. Téléchargez l'application BIBIP.",
    `2. Touchez « Créer un compte » avec cette adresse e-mail (${email}), puis confirmez-la avec le code reçu par e-mail.`,
    '3. Sur la page « Bienvenue », saisissez le code propriétaire ci-dessus.',
    '',
    `Ce code ne fonctionne qu'avec ${email} et reste valable ${OWNER_CODE_VALIDITY_DAYS} jours. Ne le partagez pas.`,
    '',
    "L'équipe BIBIP",
    '',
    '— — —',
    '',
    `وكالتك «${agency}» جاهزة على BIBIP.`,
    `رمز المالك: ${code}`,
    `1. نزّل تطبيق BIBIP.`,
    `2. اختر «إنشاء حساب» بنفس هذا البريد (${email}) وأكّده بالرمز الذي سيصلك.`,
    '3. في صفحة «مرحباً» أدخل رمز المالك.',
    `الرمز صالح ${OWNER_CODE_VALIDITY_DAYS} يوماً ولا يعمل إلا مع هذا البريد. لا تشاركه.`,
  ].join('\n');

  const html = `<!doctype html>
<html><body style="margin:0;padding:24px;background:#F2F2F0;font-family:Arial,Helvetica,sans-serif;color:#202527;">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;padding:28px;">
    <h2 style="margin:0 0 12px;font-size:20px;">Bienvenue sur BIBIP</h2>
    <p style="font-size:15px;line-height:1.6;">${escapeHtml(greeting)}<br>Votre agence <strong>${escapeHtml(agency)}</strong> est prête.</p>
    <p style="font-size:13px;margin:16px 0 6px;color:#5E6466;">Votre code propriétaire</p>
    <p style="font-size:26px;letter-spacing:2px;font-weight:bold;background:#FFF3EB;border:1px solid #EC7A45;border-radius:12px;padding:14px;text-align:center;margin:0 0 16px;">${escapeHtml(code)}</p>
    <ol style="font-size:14px;line-height:1.7;padding-left:20px;">
      <li>Téléchargez l'application BIBIP.</li>
      <li>Touchez « Créer un compte » avec cette adresse e-mail (<strong>${escapeHtml(email)}</strong>), puis confirmez-la avec le code reçu par e-mail.</li>
      <li>Sur la page « Bienvenue », saisissez le code propriétaire ci-dessus.</li>
    </ol>
    <p style="font-size:12px;line-height:1.6;color:#5E6466;">Ce code ne fonctionne qu'avec ${escapeHtml(email)} et reste valable ${OWNER_CODE_VALIDITY_DAYS} jours. Ne le partagez pas.</p>
    <hr style="border:none;border-top:1px solid #E2E4E5;margin:20px 0;">
    <div dir="rtl" style="font-size:14px;line-height:1.8;">
      <p style="margin:0 0 6px;">وكالتك <strong>${escapeHtml(agency)}</strong> جاهزة على BIBIP.</p>
      <p style="margin:0 0 6px;">رمز المالك: <strong>${escapeHtml(code)}</strong></p>
      <p style="margin:0;">نزّل التطبيق، اختر «إنشاء حساب» بنفس هذا البريد (${escapeHtml(email)}) وأكّده، ثم في صفحة «مرحباً» أدخل رمز المالك. الرمز صالح ${OWNER_CODE_VALIDITY_DAYS} يوماً ولا تشاركه.</p>
    </div>
  </div>
</body></html>`;

  return { subject, text, html };
}
