import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EmailDeliveryProvider } from '../src/providers/email-delivery.provider.js';

const emailJsSettings = {
  SERVICE_ID: 'service-id',
  TEMPLATE_ID: 'template-id',
  PUBLIC_KEY: 'public-key',
  EMAILJS_PRIVATE_KEY: 'private-key',
};

function createProvider(settings: Record<string, string>) {
  const config = { get: (key: string) => settings[key] } as unknown as ConfigService;
  return new EmailDeliveryProvider(config);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('EmailDeliveryProvider', () => {
  it('uses the same EmailJS template for registration codes, worded as email verification', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    const provider = createProvider(emailJsSettings);
    expect(await provider.sendVerificationCode('member@example.com', '123456')).toBe(true);
    const registration = JSON.parse(String(fetch.mock.calls[0][1]?.body));
    await provider.sendPasswordReset('member@example.com', '123456');
    const reset = JSON.parse(String(fetch.mock.calls[1][1]?.body));
    const wording = ['title', 'intro', 'note', 'preheader'];
    const rest = (body: { template_params: Record<string, string> }) => ({ ...body, template_params: Object.fromEntries(Object.entries(body.template_params).filter(([key]) => !wording.includes(key))) });
    expect(rest(reset)).toEqual(rest(registration));
    expect(registration.template_params).toMatchObject({ title: 'Verify your email', preheader: 'Your PhysiqueQuest verification code' });
    expect(reset.template_params.title).toBe('Reset your password');
  });

  it('uses the existing legacy mailer for registration codes', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(null, { status: 202 }));
    vi.stubGlobal('fetch', fetch);
    const provider = createProvider({ EMAIL_DELIVERY_URL: 'https://delivery.example.test/send', EMAIL_DELIVERY_API_KEY: 'legacy-key' });
    expect(await provider.sendVerificationCode('member@example.com', '123456')).toBe(true);
  });
  it('sends the reset code through EmailJS with the configured template parameters', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    const provider = createProvider(emailJsSettings);

    expect(provider.isAvailable()).toBe(true);
    await expect(provider.sendPasswordReset('member@example.com', '123456', '  Toji Fushiguro  ')).resolves.toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledWith('https://api.emailjs.com/api/v1.0/email/send', expect.objectContaining({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: 'service-id',
        template_id: 'template-id',
        user_id: 'public-key',
        accessToken: 'private-key',
        template_params: {
          email: 'member@example.com',
          passcode: '123456',
          time: '10 minutes',
          name: 'Toji',
          title: 'Reset your password',
          intro: 'Use this code in PhysiqueQuest to reset your password.',
          note: "If you didn't ask to reset your password, you can ignore this email. Your password stays the same.",
          preheader: 'Your PhysiqueQuest password reset code',
        },
      }),
    }));
  });

  it.each([
    ['Mary-Jane Watson', 'Mary-Jane'],
    ['Toji', 'Toji'],
    ['Ana\tMaria Santos', 'Ana'],
    ['   ', 'there'],
  ])('uses a first-name greeting for %j', async (name, expected) => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    await createProvider(emailJsSettings).sendPasswordReset('member@example.com', '123456', name);
    const payload = JSON.parse(String(fetch.mock.calls[0][1]?.body));
    expect(payload.template_params.name).toBe(expected);
  });

  it('does not require a private key when the EmailJS public key is configured', () => {
    const provider = createProvider({
      SERVICE_ID: 'service-id',
      TEMPLATE_ID: 'template-id',
      PUBLIC_KEY: 'public-key',
    });

    expect(provider.isAvailable()).toBe(true);
  });

  it('uses the legacy delivery endpoint when EmailJS is not configured', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 202 }));
    vi.stubGlobal('fetch', fetch);
    const provider = createProvider({
      EMAIL_DELIVERY_URL: 'https://delivery.example.test/send',
      EMAIL_DELIVERY_API_KEY: 'legacy-key',
    });

    expect(provider.isAvailable()).toBe(true);
    await expect(provider.sendPasswordReset('member@example.com', '123456')).resolves.toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledWith('https://delivery.example.test/send', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({
        template: 'password-reset',
        to: 'member@example.com',
        token: '123456',
        expiresInMinutes: 10,
      }),
    }));
  });

  it('reports a rejected EmailJS delivery with a classified reason', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('invalid service', { status: 400 })));
    const provider = createProvider(emailJsSettings);

    await expect(provider.sendPasswordReset('member@example.com', '123456')).resolves.toEqual({
      ok: false,
      code: 'EMAIL_PROVIDER_REJECTED',
      status: 400,
      reason: 'invalid service',
    });
  });

  it('classifies an authentication rejection from EmailJS', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 403 })));
    const provider = createProvider(emailJsSettings);

    await expect(provider.sendPasswordReset('member@example.com', '123456')).resolves.toMatchObject({
      ok: false,
      code: 'EMAIL_PROVIDER_AUTH',
      status: 403,
    });
  });

  it('reports when no provider is configured', async () => {
    const provider = createProvider({});

    await expect(provider.sendPasswordReset('member@example.com', '123456')).resolves.toMatchObject({
      ok: false,
      code: 'EMAIL_NOT_CONFIGURED',
    });
  });
});

describe('EmailDeliveryProvider feedback alerts', () => {
  const feedback = { rating: 4, category: 'bug', message: 'Scan <button> froze', platform: 'android', appVersion: '1.6.3', userName: 'Sam', userEmail: 'sam@example.test', sentAt: new Date('2026-11-28T00:00:00Z') };
  it('sends feedback through the EmailJS feedback template to the lead programmer by default', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    expect(await createProvider({ ...emailJsSettings, FEEDBACK_TEMPLATE_ID: 'feedback-template' }).sendFeedback(feedback)).toBe(true);
    const body = JSON.parse(String(fetch.mock.calls[0][1]?.body));
    expect(body).toMatchObject({ service_id: 'service-id', template_id: 'feedback-template', template_params: { email: 'waletcharlesjames3@gmail.com', category: 'bug', message: 'Scan <button> froze', from_user: 'Sam <sam@example.test>', device: 'android v1.6.3' } });
    expect(body.template_params.rating).toBe('★★★★☆ (4/5)');
  });
  it('sends a ready-made, escaped body_html for the shared template', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    await createProvider({ ...emailJsSettings, FEEDBACK_TEMPLATE_ID: 'feedback-template' }).sendFeedback(feedback);
    const html = JSON.parse(String(fetch.mock.calls[0][1]?.body)).template_params.body_html as string;
    expect(html).toContain('Scan &lt;button&gt; froze');
    expect(html).not.toContain('<button>');
    expect(html).toContain('Sam &lt;sam@example.test&gt;');
  });
  it('honours FEEDBACK_NOTIFY_EMAIL and never reuses the verification-code template', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    expect(await createProvider(emailJsSettings).sendFeedback(feedback)).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    await createProvider({ ...emailJsSettings, FEEDBACK_TEMPLATE_ID: 'feedback-template', FEEDBACK_NOTIFY_EMAIL: 'team@example.test' }).sendFeedback(feedback);
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body)).template_params.email).toBe('team@example.test');
  });
  it('reports a rejected or unreachable provider as not sent', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('bad template', { status: 400 })));
    expect(await createProvider({ ...emailJsSettings, FEEDBACK_TEMPLATE_ID: 'feedback-template' }).sendFeedback(feedback)).toBe(false);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    expect(await createProvider({ ...emailJsSettings, FEEDBACK_TEMPLATE_ID: 'feedback-template' }).sendFeedback(feedback)).toBe(false);
  });
});

describe('EmailDeliveryProvider early-access invites', () => {
  it('falls back to the shared feedback template and sends the invite body', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    expect(await createProvider({ ...emailJsSettings, FEEDBACK_TEMPLATE_ID: 'feedback-template' }).sendInvite({ to: 'ana@example.test', firstName: 'Ana <b>', downloadUrl: 'https://api.example.test/api/early-access/download?t=abc' })).toBe(true);
    const body = JSON.parse(String(fetch.mock.calls[0][1]?.body));
    expect(body).toMatchObject({ template_id: 'feedback-template', template_params: { email: 'ana@example.test', subject: 'Ana <b>, your PhysiqueQuest early access is ready' } });
    expect(body.template_params.body_html).toContain('You&rsquo;re in, Ana &lt;b&gt;.');
    expect(body.template_params.body_html).toContain('href="https://api.example.test/api/early-access/download?t=abc"');
    expect(body.template_params.body_html).not.toContain('releases/download');
  });
  it('prefers INVITE_TEMPLATE_ID and skips when no template is set', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    expect(await createProvider(emailJsSettings).sendInvite({ to: 'a@example.test', firstName: 'A', downloadUrl: 'u' })).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    await createProvider({ ...emailJsSettings, FEEDBACK_TEMPLATE_ID: 'f', INVITE_TEMPLATE_ID: 'i' }).sendInvite({ to: 'a@example.test', firstName: 'A', downloadUrl: 'u' });
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body)).template_id).toBe('i');
  });
});

describe('branded emails', () => {
  it('puts the PhysiqueQuest logo in every email the backend builds', async () => {
    const { mailTemplate, LOGO_URL } = await import('../src/providers/mail.provider.js');
    const messages = [
      { template: 'verification-code', to: 'a@example.test', token: '123456' },
      { template: 'password-reset', to: 'a@example.test', token: '123456' },
      { template: 'verification', to: 'a@example.test', token: 't', verificationUrl: 'https://example.test/v' },
      { template: 'feedback', to: 'a@example.test', subject: 's', text: 't', html: '<p>hi</p>' },
    ] as const;
    for (const message of messages) expect(mailTemplate(message).html).toContain(`<img src="${LOGO_URL}"`);
  });
});
