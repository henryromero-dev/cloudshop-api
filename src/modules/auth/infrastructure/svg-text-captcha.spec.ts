import { afterEach, describe, expect, it, vi } from 'vitest';
import { SvgTextCaptcha } from './svg-text-captcha.js';

const settings = (enabled: boolean) => ({ get: () => enabled }) as never;

/** Reads the answer back by brute force is impossible, so the test peeks at the private store. */
const answerOf = (captcha: SvgTextCaptcha, id: string): string =>
  (captcha as unknown as { pending: Map<string, { answer: string }> }).pending.get(id)!.answer;

afterEach(() => vi.useRealTimers());

describe('SvgTextCaptcha', () => {
  it('follows the TEXT_CAPTCHA_ENABLED setting', () => {
    expect(new SvgTextCaptcha(settings(true)).enabled).toBe(true);
    expect(new SvgTextCaptcha(settings(false)).enabled).toBe(false);
  });

  it('issues an SVG picture with no readable text and an answer of 5 unambiguous characters', () => {
    const captcha = new SvgTextCaptcha(settings(true));
    const { id, image } = captcha.issue();

    expect(image).toMatch(/^data:image\/svg\+xml;base64,/);
    const svg = Buffer.from(image.split(',')[1], 'base64').toString();
    expect(svg).toContain('<svg');
    expect(svg).not.toContain('<text');
    expect(answerOf(captcha, id)).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
  });

  it('accepts the answer once, ignoring case and spaces', () => {
    const captcha = new SvgTextCaptcha(settings(true));
    const { id } = captcha.issue();
    const answer = answerOf(captcha, id);

    expect(captcha.verify(id, ` ${answer.toLowerCase()} `)).toBe(true);
    expect(captcha.verify(id, answer)).toBe(false);
  });

  it('burns the challenge on a wrong answer', () => {
    const captcha = new SvgTextCaptcha(settings(true));
    const { id } = captcha.issue();
    const answer = answerOf(captcha, id);

    expect(captcha.verify(id, 'WRONG')).toBe(false);
    expect(captcha.verify(id, answer)).toBe(false);
  });

  it('rejects unknown ids and expired challenges', () => {
    vi.useFakeTimers();
    const captcha = new SvgTextCaptcha(settings(true));
    const { id } = captcha.issue();
    const answer = answerOf(captcha, id);

    expect(captcha.verify('nope', answer)).toBe(false);
    vi.advanceTimersByTime(5 * 60_000 + 1);
    expect(captcha.verify(id, answer)).toBe(false);
  });
});
