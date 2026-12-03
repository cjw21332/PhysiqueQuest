import { outboundFetch } from '../common/outbound.js';
export type MailMessage = { template: 'verification' | 'verification-code' | 'password-reset'; to: string; name?: string; token: string; verificationUrl?: string }
  | { template: 'feedback'; to: string; subject: string; text: string; html: string };
export interface MailProvider { send(message: MailMessage): Promise<boolean>; }

const escape = (value: string) => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]!));
export const LOGO_URL = 'https://res.cloudinary.com/hkf3rsym/image/upload/f_png,q_auto/physiquequest-icon';
/** Every outgoing email carries the PhysiqueQuest logo header, matching the EmailJS templates. */
export const brandedEmail = (body: string) => `<div style="margin:0;padding:24px 12px;background-color:#EEF2F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A">`
  + `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 16px"><tr><td style="padding-right:10px"><img src="${LOGO_URL}" width="36" height="36" alt="PhysiqueQuest" style="display:block;width:36px;height:36px;border:0;border-radius:9px"></td><td style="font-size:18px;line-height:24px;font-weight:700;color:#0F172A">PhysiqueQuest</td></tr></table>`
  + `<div style="max-width:560px;margin:0 auto;padding:24px;background-color:#FFFFFF;border:1px solid #DDE3EA;border-top:6px solid #22C55E;border-radius:16px;font-size:15px;line-height:24px">${body}</div></div>`;
export function mailTemplate(message: MailMessage) {
  const content = mailContent(message);
  return { ...content, html: brandedEmail(content.html) };
}
function mailContent(message: MailMessage) {
  if (message.template === 'feedback') return { subject: message.subject, text: message.text, html: message.html };
  if (message.template === 'verification-code') return { subject: 'Your PhysiqueQuest verification code', text: `Your verification code is ${message.token}. It expires in 10 minutes.`, html: `<p>Your verification code is <strong>${escape(message.token)}</strong>.</p><p>It expires in 10 minutes. If you did not request this, ignore this email.</p>` };
  const verification = message.template === 'verification';
  const subject = verification ? 'Verify your PhysiqueQuest email' : 'PhysiqueQuest password reset';
  const text = verification ? `Verify your email: ${message.verificationUrl}` : `Your password reset code is ${message.token}. It expires in 10 minutes.`;
  const html = verification ? `<p>Verify your PhysiqueQuest email:</p><p><a href="${escape(message.verificationUrl!)}">Verify email</a></p><p>If you did not request this, ignore this email.</p>` : `<p>Your password reset code is <strong>${escape(message.token)}</strong>.</p><p>It expires in 10 minutes. If you did not request this, ignore this email.</p>`;
  return { subject, text, html };
}

// Console transport deliberately captures only in memory; credentials/PII never enter logs.
export class ConsoleMailProvider implements MailProvider {
  readonly messages: MailMessage[] = [];
  async send(message: MailMessage) { this.messages.push(message); if (this.messages.length > 100) this.messages.shift(); return true; }
}

export class HttpMailProvider implements MailProvider {
  constructor(private readonly env = process.env) {}
  async send(message: MailMessage) {
    const content = mailTemplate(message);
    const provider = this.env.MAIL_PROVIDER;
    const from = this.env.MAIL_FROM || 'PhysiqueQuest <noreply@example.invalid>';
    let endpoint: string, headers: Record<string, string>, body: unknown;
    if (provider === 'resend') {
      endpoint = 'https://api.resend.com/emails';
      headers = { Authorization: `Bearer ${this.env.MAIL_API_KEY}` };
      body = { from, to: [message.to], ...content };
    } else if (provider === 'brevo') {
      endpoint = 'https://api.brevo.com/v3/smtp/email'; headers = { 'api-key': this.env.MAIL_API_KEY! };
      const address = /<([^>]+)>/.exec(from)?.[1] ?? from;
      body = { sender: { name: 'PhysiqueQuest', email: address }, to: [{ email: message.to }], subject: content.subject, htmlContent: content.html, textContent: content.text };
    } else {
      endpoint = `${this.env.MAILPIT_URL || 'http://127.0.0.1:8025'}/api/v1/send`; headers = {};
      const address = /<([^>]+)>/.exec(from)?.[1] ?? from;
      body = { From: { Email: address, Name: 'PhysiqueQuest' }, To: [{ Email: message.to }], Subject: content.subject, Text: content.text, HTML: content.html };
    }
    try {
      const result = await outboundFetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000), redirect: 'error' });
      await result.arrayBuffer();
      return result.ok;
    } catch { return false; }
  }
}

export const consoleMailbox = new ConsoleMailProvider();
export function configuredMailProvider(env = process.env): MailProvider | undefined {
  if (env.MAIL_PROVIDER === 'console' && env.NODE_ENV !== 'production') return consoleMailbox;
  if (['mailpit', 'resend', 'brevo'].includes(env.MAIL_PROVIDER ?? '')) return new HttpMailProvider(env);
  return undefined;
}
