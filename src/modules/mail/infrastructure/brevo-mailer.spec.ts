import { afterEach, describe, expect, it, vi } from 'vitest';
import { MailDeliveryError } from '../../../common/errors/domain.errors.js';
import { BrevoMailer } from './brevo-mailer.js';

const settings = (values: Record<string, unknown>) => ({ get: (key: string) => values[key] }) as never;
const configured = settings({ BREVO_API_KEY: 'key-123', MAIL_FROM_EMAIL: 'orders@shop.test', MAIL_FROM_NAME: 'Baddies' });
const message = { to: 'owner@example.com', subject: 'Hi', text: 'plain', html: '<p>html</p>' };

const reply = (body: unknown, status = 201) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));

afterEach(() => vi.unstubAllGlobals());

describe('BrevoMailer', () => {
  it('is disabled unless both the API key and the sender are present', async () => {
    expect(new BrevoMailer(settings({})).enabled).toBe(false);
    expect(new BrevoMailer(settings({ BREVO_API_KEY: 'key' })).enabled).toBe(false);
    expect(new BrevoMailer(settings({ MAIL_FROM_EMAIL: 'a@b.co' })).enabled).toBe(false);
    expect(new BrevoMailer(configured).enabled).toBe(true);

    await expect(new BrevoMailer(settings({})).send(message)).rejects.toBeInstanceOf(MailDeliveryError);
  });

  it('posts the message to Brevo with the API key header', async () => {
    const fetchMock = reply({ messageId: 'abc' });
    vi.stubGlobal('fetch', fetchMock);

    await new BrevoMailer(configured).send(message);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.method).toBe('POST');
    expect(init.headers['api-key']).toBe('key-123');
    expect(JSON.parse(init.body as string)).toEqual({
      sender: { name: 'Baddies', email: 'orders@shop.test' },
      to: [{ email: 'owner@example.com' }],
      subject: 'Hi',
      htmlContent: '<p>html</p>',
      textContent: 'plain',
    });
  });

  it('reports why Brevo refused the email, without leaking the API key', async () => {
    vi.stubGlobal('fetch', reply({ code: 'unauthorized', message: 'Key not found' }, 401));

    const error = await new BrevoMailer(configured).send(message).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MailDeliveryError);
    expect((error as Error).message).toContain('401');
    expect((error as Error).message).toContain('Key not found');
    expect((error as Error).message).not.toContain('key-123');
  });

  it('fails with a delivery error when Brevo cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
    await expect(new BrevoMailer(configured).send(message)).rejects.toBeInstanceOf(MailDeliveryError);
  });
});
