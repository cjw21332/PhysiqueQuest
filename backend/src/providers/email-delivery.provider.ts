import { outboundFetch } from '../common/outbound.js';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { configuredMailProvider, LOGO_URL } from './mail.provider.js';

import { RECOVERY_CODE_VALIDITY_MINUTES as OTP_VALIDITY_MINUTES } from '../common/recovery-policy.js';

export type EmailDeliveryFailureCode =
  | 'EMAIL_NOT_CONFIGURED'
  | 'EMAIL_PROVIDER_REJECTED'
  | 'EMAIL_PROVIDER_AUTH'
  | 'EMAIL_PROVIDER_RATE_LIMITED'
  | 'EMAIL_PROVIDER_UNAVAILABLE'
  | 'EMAIL_PROVIDER_UNREACHABLE';

/** One in-app feedback entry, emailed to the team as soon as it is saved. */
export type FeedbackEmail = { rating: number; category: string; message: string; platform?: string; appVersion?: string; userName?: string; userEmail?: string; sentAt: Date };
/** Early-access invite: tells an invited tester their spot is ready. */
export type InviteEmail = { to: string; firstName: string; downloadUrl: string };
export const DEFAULT_FEEDBACK_NOTIFY_EMAIL = 'waletcharlesjames3@gmail.com';
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]!));

// EmailJS free plan allows two templates: the code email and one shared template whose content is {{{body_html}}}.
// These build that body, so feedback alerts and invites look like docs/emails/*.html without a template each.
const card = (inner: string) => `<div style="margin:0;padding:24px 12px;background-color:#EEF2F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0F172A">`
  + `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto 16px"><tr><td style="padding-right:10px"><img src="${LOGO_URL}" width="36" height="36" alt="PhysiqueQuest" style="display:block;width:36px;height:36px;border:0;border-radius:9px"></td><td style="font-size:18px;line-height:24px;font-weight:700;color:#0F172A">PhysiqueQuest</td></tr></table>`
  + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;margin:0 auto;background-color:#FFFFFF;border:1px solid #DDE3EA;border-radius:16px">`
  + `<tr><td height="6" bgcolor="#22C55E" style="height:6px;line-height:6px;font-size:0;background-color:#22C55E;border-radius:16px 16px 0 0">&nbsp;</td></tr>${inner}</table></div>`;
const row = (label: string, value: string) => `<tr><td style="padding:8px 12px 8px 0;border-top:1px solid #E2E8F0;color:#64748B;width:72px">${label}</td><td style="padding:8px 0;border-top:1px solid #E2E8F0;color:#0F172A">${escapeHtml(value)}</td></tr>`;
export function feedbackEmailHtml(f: { category: string; rating: string; message: string; from: string; device: string; sentAt: string }) {
  return card(`<tr><td style="padding:24px 24px 8px"><p style="margin:0 0 4px;color:#64748B;font-size:12px;line-height:16px;font-weight:600;letter-spacing:1.5px;text-transform:uppercase">PhysiqueQuest &middot; New feedback</p><h1 style="margin:0;font-size:22px;line-height:30px;font-weight:700;color:#0F172A">${escapeHtml(f.category)} &middot; ${escapeHtml(f.rating)}</h1></td></tr>`
    + `<tr><td style="padding:12px 24px 0"><p style="margin:0;padding:16px;background-color:#F8FAFC;border-left:4px solid #22C55E;border-radius:8px;white-space:pre-wrap;font-size:15px;line-height:24px;color:#0F172A">${escapeHtml(f.message)}</p></td></tr>`
    + `<tr><td style="padding:20px 24px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;font-size:14px;line-height:22px">${row('From', f.from)}${row('Device', f.device)}${row('Sent', f.sentAt)}</table></td></tr>`
    + `<tr><td style="padding:8px 24px 24px;color:#64748B;font-size:12px;line-height:18px">Also saved in the app_feedback collection. Review and reply from Admin &gt; Engagement.</td></tr>`);
}
export function inviteEmailHtml(name: string, email: string, downloadUrl: string) {
  const step = (n: number, text: string) => `<tr><td width="36" valign="top" style="padding:8px 0"><span style="display:inline-block;width:26px;height:26px;line-height:26px;text-align:center;border-radius:13px;background-color:#DCFCE7;color:#15803D;font-weight:700">${n}</span></td><td style="padding:10px 0;color:#0F172A">${text}</td></tr>`;
  return card(`<tr><td style="padding:24px 24px 4px"><p style="margin:0 0 4px;color:#16A34A;font-size:12px;line-height:16px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase">Early access</p><h1 style="margin:0;font-size:24px;line-height:32px;font-weight:700;color:#0F172A">You&rsquo;re in, ${escapeHtml(name)}.</h1><p style="margin:8px 0 0;font-size:15px;line-height:24px;color:#334155">Your PhysiqueQuest spot is ready. Two quick steps and you&rsquo;re training.</p></td></tr>`
    + `<tr><td style="padding:16px 24px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;font-size:15px;line-height:22px">${step(1, 'Open this email on your Android phone and tap Download PhysiqueQuest. The link is just for you.')}${step(2, `Create your account with this email: <b>${escapeHtml(email)}</b>`)}</table></td></tr>`
    + `<tr><td style="padding:20px 24px 8px"><a href="${escapeHtml(downloadUrl)}" style="display:inline-block;padding:14px 24px;border-radius:12px;background-color:#22C55E;color:#04130A;font-weight:700;font-size:16px;text-decoration:none">Download PhysiqueQuest</a></td></tr>`
    + `<tr><td style="padding:12px 24px 24px;color:#64748B;font-size:13px;line-height:20px">Thanks for testing PhysiqueQuest before launch. Tell us what works and what doesn&rsquo;t in Me &rsaquo; Send feedback. Only invited emails can create an account, so use the address this was sent to.</td></tr>`);
}

export type EmailDeliveryResult =
  | { ok: true }
  | { ok: false; code: EmailDeliveryFailureCode; status?: number; reason: string };

function classifyStatus(status: number): EmailDeliveryFailureCode {
  if (status === 401 || status === 403) return 'EMAIL_PROVIDER_AUTH';
  if (status === 429) return 'EMAIL_PROVIDER_RATE_LIMITED';
  if (status >= 500) return 'EMAIL_PROVIDER_UNAVAILABLE';
  return 'EMAIL_PROVIDER_REJECTED';
}

type CodePurpose = 'password-reset' | 'verification';
/** Wording for the shared EmailJS code template ({{title}}, {{intro}}, {{note}}, {{preheader}}); one template serves both purposes. */
const CODE_COPY: Record<CodePurpose, { title: string; intro: string; note: string; preheader: string }> = {
  'password-reset': { title: 'Reset your password', intro: 'Use this code in PhysiqueQuest to reset your password.', note: "If you didn't ask to reset your password, you can ignore this email. Your password stays the same.", preheader: 'Your PhysiqueQuest password reset code' },
  verification: { title: 'Verify your email', intro: 'Use this code in PhysiqueQuest to confirm your email address.', note: "If you didn't try to sign up or sign in to PhysiqueQuest, you can ignore this email.", preheader: 'Your PhysiqueQuest verification code' },
};

@Injectable()
export class EmailDeliveryProvider {
  private readonly logger = new Logger(EmailDeliveryProvider.name);

  constructor(private readonly config: ConfigService) {}

  private serviceId() {
    return this.config.get<string>('SERVICE_ID') ?? this.config.get<string>('EMAILJS_SERVICE_ID');
  }

  private templateId() {
    return this.config.get<string>('TEMPLATE_ID') ?? this.config.get<string>('EMAILJS_TEMPLATE_ID');
  }

  private publicKey() {
    return this.config.get<string>('PUBLIC_KEY') ?? this.config.get<string>('EMAILJS_PUBLIC_KEY');
  }

  /** Member-by-member view of which provider settings are present, for diagnostics. */
  diagnostics() {
    return {
      available: this.isAvailable(),
      serviceId: Boolean(this.serviceId()),
      templateId: Boolean(this.templateId()),
      publicKey: Boolean(this.publicKey()),
      privateKey: Boolean(this.config.get<string>('EMAILJS_PRIVATE_KEY')),
      legacyEndpoint: Boolean(this.config.get<string>('EMAIL_DELIVERY_URL')),
    };
  }

  isAvailable() {
    if (configuredMailProvider()) return true;
    return Boolean(this.serviceId() && this.templateId() && this.publicKey())
      || Boolean(this.config.get<string>('EMAIL_DELIVERY_URL') && this.config.get<string>('EMAIL_DELIVERY_API_KEY'));
  }

  async sendVerificationCode(email: string, code: string) {
    const provider = configuredMailProvider();
    if (provider) return provider.send({ template: 'verification-code', to: email, token: code });
    return (await this.sendPasswordReset(email, code, 'there', 'verification')).ok;
  }

  /** Recipient for feedback alerts: FEEDBACK_NOTIFY_EMAIL, else the lead programmer's address. */
  feedbackRecipient() {
    return this.config.get<string>('FEEDBACK_NOTIFY_EMAIL')?.trim() || DEFAULT_FEEDBACK_NOTIFY_EMAIL;
  }

  /**
   * Emails one feedback entry to the team. Uses the configured mail provider (Resend, Brevo, Mailpit) when set,
   * otherwise EmailJS with FEEDBACK_TEMPLATE_ID (see docs/emails/feedback-template.html). Never throws.
   */
  async sendFeedback(feedback: FeedbackEmail): Promise<boolean> {
    const to = this.feedbackRecipient();
    const stars = `${'★'.repeat(feedback.rating)}${'☆'.repeat(5 - feedback.rating)}`;
    const from = feedback.userName || feedback.userEmail ? `${feedback.userName ?? 'A user'}${feedback.userEmail ? ` <${feedback.userEmail}>` : ''}` : 'A signed-in user';
    const device = [feedback.platform, feedback.appVersion && `v${feedback.appVersion}`].filter(Boolean).join(' ') || 'unknown device';
    // No "/" here: EmailJS escapes it in {{subject}} and inboxes show "5&#x2F;5".
    const subject = `PhysiqueQuest feedback: ${feedback.category} · ${feedback.rating} of 5`;
    const provider = configuredMailProvider();
    if (provider) {
      const text = `${subject}

From: ${from}
Device: ${device}
Rating: ${stars}
Sent: ${feedback.sentAt.toISOString()}

${feedback.message}`;
      const html = `<h2>New PhysiqueQuest feedback</h2><p><b>Type:</b> ${escapeHtml(feedback.category)}<br><b>Rating:</b> ${stars} (${feedback.rating}/5)<br><b>From:</b> ${escapeHtml(from)}<br><b>Device:</b> ${escapeHtml(device)}<br><b>Sent:</b> ${feedback.sentAt.toISOString()}</p><p style="white-space:pre-wrap">${escapeHtml(feedback.message)}</p>`;
      return provider.send({ template: 'feedback', to, subject, text, html }).catch(() => false);
    }
    const serviceId = this.serviceId(), publicKey = this.publicKey();
    const templateId = this.config.get<string>('FEEDBACK_TEMPLATE_ID');
    if (!serviceId || !publicKey || !templateId) {
      this.logger.warn('Feedback email skipped: set FEEDBACK_TEMPLATE_ID (EmailJS) or MAIL_PROVIDER.');
      return false;
    }
    const privateKey = this.config.get<string>('EMAILJS_PRIVATE_KEY');
    try {
      const response = await outboundFetch('https://api.emailjs.com/api/v1.0/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_id: serviceId, template_id: templateId, user_id: publicKey,
          ...(privateKey ? { accessToken: privateKey } : {}),
          template_params: { email: to, subject, category: feedback.category, rating: `${stars} (${feedback.rating}/5)`, message: feedback.message, from_user: from, device, sent_at: feedback.sentAt.toISOString(),
            body_html: feedbackEmailHtml({ category: feedback.category, rating: `${stars} (${feedback.rating}/5)`, message: feedback.message, from, device, sentAt: feedback.sentAt.toISOString() }) },
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) { this.failure(response.status, await response.text().catch(() => '')); return false; }
      return true;
    } catch {
      this.logger.error('Feedback email request failed (EMAIL_PROVIDER_UNREACHABLE)');
      return false;
    }
  }

  /**
   * Emails an early-access invite. Uses the configured mail provider when set,
   * otherwise EmailJS with INVITE_TEMPLATE_ID or the shared FEEDBACK_TEMPLATE_ID ({{{body_html}}}). Never throws.
   */
  async sendInvite(invite: InviteEmail): Promise<boolean> {
    const name = invite.firstName.trim() || 'there';
    // No apostrophes or slashes: EmailJS HTML-escapes them in {{subject}}.
    const subject = `${name}, your PhysiqueQuest early access is ready`;
    const provider = configuredMailProvider();
    if (provider) {
      const text = `Hi ${name},

Your PhysiqueQuest early access spot is ready.

1. On your Android phone, download the app with your personal link: ${invite.downloadUrl}
2. Create your account with this email address: ${invite.to}

Thanks for testing PhysiqueQuest before launch. Tell us what works and what doesn't in Me > Send feedback.`;
      const html = `<h2 style="margin:0 0 12px">You're in, ${escapeHtml(name)}.</h2><p>Your PhysiqueQuest early access spot is ready.</p><ol><li><a href="${escapeHtml(invite.downloadUrl)}">Download the Android app</a> (your personal link)</li><li>Create your account with this email address: <b>${escapeHtml(invite.to)}</b></li></ol><p>Thanks for testing PhysiqueQuest before launch. Tell us what works and what doesn't in Me &rsaquo; Send feedback.</p>`;
      return provider.send({ template: 'invite', to: invite.to, subject, text, html }).catch(() => false);
    }
    const serviceId = this.serviceId(), publicKey = this.publicKey();
    // Falls back to the shared feedback template, whose content is {{{body_html}}}.
    const templateId = this.config.get<string>('INVITE_TEMPLATE_ID') || this.config.get<string>('FEEDBACK_TEMPLATE_ID');
    if (!serviceId || !publicKey || !templateId) {
      this.logger.warn('Invite email skipped: set FEEDBACK_TEMPLATE_ID or INVITE_TEMPLATE_ID (EmailJS), or MAIL_PROVIDER.');
      return false;
    }
    const privateKey = this.config.get<string>('EMAILJS_PRIVATE_KEY');
    try {
      const response = await outboundFetch('https://api.emailjs.com/api/v1.0/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_id: serviceId, template_id: templateId, user_id: publicKey,
          ...(privateKey ? { accessToken: privateKey } : {}),
          template_params: { email: invite.to, subject, name, install_url: invite.downloadUrl, body_html: inviteEmailHtml(name, invite.to, invite.downloadUrl) },
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) { this.failure(response.status, await response.text().catch(() => '')); return false; }
      return true;
    } catch {
      this.logger.error('Invite email request failed (EMAIL_PROVIDER_UNREACHABLE)');
      return false;
    }
  }

  async sendPasswordReset(email: string, token: string, name = 'there', purpose: CodePurpose = 'password-reset'): Promise<EmailDeliveryResult> {
    const provider = configuredMailProvider();
    if (provider) return await provider.send({ template: 'password-reset', to: email, token, name }) ? { ok: true } : { ok: false, code: 'EMAIL_PROVIDER_UNAVAILABLE', reason: 'Mail delivery failed.' };
    const serviceId = this.serviceId();
    const templateId = this.templateId();
    const publicKey = this.publicKey();
    if (serviceId && templateId && publicKey) {
      return this.sendWithEmailJs(email, token, serviceId, templateId, publicKey, name, purpose);
    }

    const endpoint = this.config.get<string>('EMAIL_DELIVERY_URL');
    const apiKey = this.config.get<string>('EMAIL_DELIVERY_API_KEY');
    if (endpoint && apiKey) {
      return this.sendWithLegacyEndpoint(email, token, endpoint, apiKey);
    }

    const reason = 'No email provider is configured.';
    this.logger.warn(reason);
    return { ok: false, code: 'EMAIL_NOT_CONFIGURED', reason };
  }

  private async sendWithEmailJs(
    email: string,
    token: string,
    serviceId: string,
    templateId: string,
    publicKey: string,
    name: string,
    purpose: CodePurpose = 'password-reset',
  ): Promise<EmailDeliveryResult> {
    const privateKey = this.config.get<string>('EMAILJS_PRIVATE_KEY');
    try {
      const response = await outboundFetch('https://api.emailjs.com/api/v1.0/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_id: serviceId,
          template_id: templateId,
          user_id: publicKey,
          ...(privateKey ? { accessToken: privateKey } : {}),
          template_params: {
            email,
            passcode: token,
            time: `${OTP_VALIDITY_MINUTES} minutes`,
            name: name.trim().split(/\s+/)[0] || 'there',
            ...CODE_COPY[purpose],
          },
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        return this.failure(response.status, await response.text().catch(() => ''));
      }
      return { ok: true };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error('EmailJS request failed (EMAIL_PROVIDER_UNREACHABLE)');
      return { ok: false, code: 'EMAIL_PROVIDER_UNREACHABLE', reason };
    }
  }

  private async sendWithLegacyEndpoint(
    email: string,
    token: string,
    endpoint: string,
    apiKey: string,
  ): Promise<EmailDeliveryResult> {
    try {
      const response = await outboundFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ template: 'password-reset', to: email, token, expiresInMinutes: OTP_VALIDITY_MINUTES }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        return this.failure(response.status, await response.text().catch(() => ''));
      }
      return { ok: true };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error('Legacy email delivery request failed (EMAIL_PROVIDER_UNREACHABLE)');
      return { ok: false, code: 'EMAIL_PROVIDER_UNREACHABLE', reason };
    }
  }

  /** Turns a rejected provider response into a classified, logged failure. */
  private failure(status: number, body: string): EmailDeliveryResult {
    const code = classifyStatus(status);
    const reason = body.trim().slice(0, 500) || `Email provider responded with status ${status}.`;
    const detail = /template/i.test(body) ? 'template' : /service/i.test(body) ? 'service' : /quota|limit/i.test(body) ? 'quota' : /user|key|account/i.test(body) ? 'account' : 'other';
    this.logger.error(`Email delivery failed (${status}, ${code}, ${detail})`);
    return { ok: false, code, status, reason };
  }
}
