// M3ak — envoi d'e-mails par SMTP, commun aux fonctions serveur (invitations, code propriétaire).
//
// Secrets à définir (Supabase → Edge Functions → Secrets) :
//   SMTP_USER        identifiant SMTP (Gmail : l'adresse ; Brevo : l'identifiant « xxxxx@smtp-brevo.com »)
//   SMTP_PASSWORD    mot de passe d'application Gmail, ou clé SMTP Brevo
//   SMTP_HOST        (optionnel) serveur ; par défaut smtp.gmail.com (Brevo : smtp-relay.brevo.com)
//   SMTP_PORT        (optionnel) port ; par défaut 465 (Brevo : 587)
//   SMTP_FROM_EMAIL  (optionnel) adresse d'expéditeur vérifiée ; par défaut SMTP_USER (obligatoire avec Brevo)
//   SMTP_FROM_NAME   (optionnel) nom affiché ; par défaut « M3ak »
//
// Les identifiants restent des secrets serveur : jamais dans l'app mobile ni dans la console web.

import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts';

export type Mail = { to: string; subject: string; text: string; html: string };

export async function sendMail(mail: Mail): Promise<{ sent: boolean; error?: string }> {
  const user = Deno.env.get('SMTP_USER');
  const password = Deno.env.get('SMTP_PASSWORD');
  if (!user || !password) {
    return { sent: false, error: 'smtp_not_configured' };
  }

  const hostname = Deno.env.get('SMTP_HOST') ?? 'smtp.gmail.com';
  const port = Number(Deno.env.get('SMTP_PORT') ?? '465');
  const fromEmail = Deno.env.get('SMTP_FROM_EMAIL') ?? user;
  const fromName = Deno.env.get('SMTP_FROM_NAME') ?? 'M3ak';

  const client = new SMTPClient({
    // Port 465 : TLS direct. Port 587 : la connexion s'ouvre en clair puis passe en TLS (STARTTLS).
    connection: { hostname, port, tls: port === 465, auth: { username: user, password } },
  });

  try {
    await client.send({
      from: `${fromName} <${fromEmail}>`,
      to: mail.to,
      subject: mail.subject,
      content: mail.text,
      html: mail.html,
    });
    return { sent: true };
  } catch (error) {
    console.error("Échec de l'envoi SMTP :", error instanceof Error ? error.message : error);
    return { sent: false, error: 'smtp_send_failed' };
  } finally {
    try {
      await client.close();
    } catch {
      // connexion déjà fermée
    }
  }
}
