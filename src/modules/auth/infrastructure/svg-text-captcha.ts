import { randomBytes, randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../../config/env.js';
import { TextCaptcha, TextChallenge } from '../domain/text-captcha.js';

/** No I, O, 0 or 1: they look alike and would make honest visitors fail. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'.split('');
const LENGTH = 5;
const TTL_MS = 5 * 60_000;
const MAX_PENDING = 10_000;

/** 5x7 bitmap per character. Drawn as shapes, never as <text>, so the characters are not readable from the markup. */
const GLYPHS: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
};

const CELL = 6;
const GLYPH_W = 5 * CELL;
const GLYPH_H = 7 * CELL;
const SLOT = 34;
const WIDTH = LENGTH * SLOT + 16;
const HEIGHT = 64;
const COLORS = ['#1e293b', '#312e81', '#134e4a', '#7f1d1d', '#4c1d95'];

const between = (min: number, max: number): number => min + (randomInt(0, 10_000) / 10_000) * (max - min);
const pick = <T>(items: readonly T[]): T => items[randomInt(0, items.length)];
const round = (value: number): number => Math.round(value * 10) / 10;

/** Random characters drawn as a slightly crooked SVG with noise lines. Pending challenges live in memory. */
@Injectable()
export class SvgTextCaptcha extends TextCaptcha {
  public readonly enabled: boolean;
  private readonly pending = new Map<string, { answer: string; expiresAt: number }>();

  constructor(settings: ConfigService<Env, true>) {
    super();
    this.enabled = settings.get('TEXT_CAPTCHA_ENABLED', { infer: true });
  }

  public issue(): TextChallenge {
    this.prune();
    const answer = Array.from({ length: LENGTH }, () => pick(ALPHABET)).join('');
    const id = randomBytes(18).toString('base64url');
    this.pending.set(id, { answer, expiresAt: Date.now() + TTL_MS });
    const svg = this.draw(answer);
    return { id, image: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}` };
  }

  public verify(id: string, answer: string): boolean {
    const challenge = this.pending.get(id);
    this.pending.delete(id);
    if (!challenge || challenge.expiresAt < Date.now()) {
      return false;
    }
    return answer.trim().toUpperCase() === challenge.answer;
  }

  private prune(): void {
    const now = Date.now();
    for (const [id, challenge] of this.pending) {
      if (challenge.expiresAt < now) {
        this.pending.delete(id);
      }
    }
    // Under flood the oldest go first (insertion order), so memory stays bounded.
    for (const id of this.pending.keys()) {
      if (this.pending.size < MAX_PENDING) {
        break;
      }
      this.pending.delete(id);
    }
  }

  private draw(text: string): string {
    const parts: string[] = [];
    const noiseLine = (): string =>
      `<path d="M${round(between(0, WIDTH))} ${round(between(0, HEIGHT))} Q${round(between(0, WIDTH))} ${round(between(0, HEIGHT))} ${round(between(0, WIDTH))} ${round(between(0, HEIGHT))}" stroke="${pick(COLORS)}" stroke-opacity=".4" stroke-width="1.2" fill="none"/>`;

    for (let i = 0; i < 2; i++) parts.push(noiseLine());

    text.split('').forEach((char, index) => {
      const x = 10 + index * SLOT + between(-2, 3);
      const y = (HEIGHT - GLYPH_H) / 2 + between(-5, 5);
      const angle = round(between(-16, 16));
      const cells: string[] = [];
      GLYPHS[char].forEach((row, r) => {
        row.split('').forEach((bit, c) => {
          if (bit === '1') {
            cells.push(
              `<rect x="${round(c * CELL + between(-0.3, 0.3))}" y="${round(r * CELL + between(-0.3, 0.3))}" width="${CELL + 0.4}" height="${CELL + 0.4}" rx="1.6"/>`,
            );
          }
        });
      });
      parts.push(
        `<g fill="${pick(COLORS)}" transform="translate(${round(x)} ${round(y)}) rotate(${angle} ${GLYPH_W / 2} ${GLYPH_H / 2})">${cells.join('')}</g>`,
      );
    });

    for (let i = 0; i < 2; i++) parts.push(noiseLine());
    for (let i = 0; i < 20; i++) {
      parts.push(
        `<circle cx="${round(between(0, WIDTH))}" cy="${round(between(0, HEIGHT))}" r="${round(between(0.6, 1.4))}" fill="${pick(COLORS)}" fill-opacity=".35"/>`,
      );
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f8fafc"/><stop offset="1" stop-color="#e8edf3"/></linearGradient></defs><rect width="100%" height="100%" rx="10" fill="url(#bg)"/>${parts.join('')}</svg>`;
  }
}
