import { afterEach, describe, expect, it, vi } from 'vitest';
import { CaptchaUnavailableError } from '../../../common/errors/domain.errors.js';
import { TurnstileCaptchaVerifier } from './turnstile-captcha-verifier.js';

const settings = (values: Record<string, unknown>) => ({ get: (key: string) => values[key] }) as never;
const configured = settings({ TURNSTILE_SITE_KEY: 'site', TURNSTILE_SECRET_KEY: 'secret' });

const reply = (body: unknown, status = 200) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));

afterEach(() => vi.unstubAllGlobals());

describe('TurnstileCaptchaVerifier', () => {
  it('is disabled unless both keys are present', () => {
    expect(new TurnstileCaptchaVerifier(settings({})).enabled).toBe(false);
    expect(new TurnstileCaptchaVerifier(settings({ TURNSTILE_SITE_KEY: 'site' })).enabled).toBe(false);
    expect(new TurnstileCaptchaVerifier(settings({ TURNSTILE_SECRET_KEY: 'secret' })).siteKey).toBeNull();

    const verifier = new TurnstileCaptchaVerifier(configured);
    expect(verifier.enabled).toBe(true);
    expect(verifier.siteKey).toBe('site');
  });

  it('posts the secret, the token and the client address to Cloudflare', async () => {
    const fetchMock = reply({ success: true });
    vi.stubGlobal('fetch', fetchMock);

    await expect(new TurnstileCaptchaVerifier(configured).verify('tok', '9.9.9.9')).resolves.toBe(true);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(init.method).toBe('POST');
    expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({ secret: 'secret', response: 'tok', remoteip: '9.9.9.9' });
  });

  it('answers false when Cloudflare says the token is not valid', async () => {
    vi.stubGlobal('fetch', reply({ success: false, 'error-codes': ['invalid-input-response'] }));
    await expect(new TurnstileCaptchaVerifier(configured).verify('tok')).resolves.toBe(false);
  });

  it('fails closed when Cloudflare cannot be reached or answers an error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
    await expect(new TurnstileCaptchaVerifier(configured).verify('tok')).rejects.toBeInstanceOf(CaptchaUnavailableError);

    vi.stubGlobal('fetch', reply({}, 500));
    await expect(new TurnstileCaptchaVerifier(configured).verify('tok')).rejects.toBeInstanceOf(CaptchaUnavailableError);
  });
});
