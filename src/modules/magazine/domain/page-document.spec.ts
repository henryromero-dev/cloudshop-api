import { describe, expect, it } from 'vitest';
import { imageUrlFor, newImageKey } from '../../../common/domain/media.js';
import { BusinessRuleError } from '../../../common/errors/domain.errors.js';
import { PageDocument, emptyPageDocument, imageUrlsOf, parsePageDocument } from './page-document.js';

const frame = { x: 10, y: 10, w: 40, h: 20, rotation: 0, opacity: 1, locked: false, hidden: false };
const text = (id: string) => ({
  ...frame,
  id,
  type: 'text' as const,
  html: '<p>Hola</p>',
  fontFamily: 'Georgia',
  fontSize: 4,
  color: '#111111',
  align: 'left' as const,
  lineHeight: 1.2,
  letterSpacing: 0,
});
const image = (id: string, url: string) => ({ ...frame, id, type: 'image' as const, url, alt: '', fit: 'cover' as const, radius: 0 });

describe('page document', () => {
  it('accepts an empty page', () => {
    expect(parsePageDocument(emptyPageDocument())).toEqual(emptyPageDocument());
  });

  it('keeps the order of the elements: the first is at the back', () => {
    const doc = { ...emptyPageDocument(), elements: [text('back'), text('middle'), text('front')] };
    expect(parsePageDocument(doc).elements.map((element) => element.id)).toEqual(['back', 'middle', 'front']);
  });

  it('rejects two elements with the same id', () => {
    const doc = { ...emptyPageDocument(), elements: [text('same'), text('same')] };
    expect(() => parsePageDocument(doc)).toThrow(BusinessRuleError);
  });

  it('rejects anything that is not part of the contract', () => {
    const doc = { ...emptyPageDocument(), script: 'alert(1)' };
    expect(() => parsePageDocument(doc)).toThrow(/invalid|not valid/i);
    const element = { ...text('a'), onclick: 'alert(1)' };
    expect(() => parsePageDocument({ ...emptyPageDocument(), elements: [element] })).toThrow(BusinessRuleError);
  });

  it('rejects colours that are not hex, so no css can be smuggled in', () => {
    const doc = { ...emptyPageDocument(), background: { type: 'color', color: 'red; background:url(//evil)' } };
    expect(() => parsePageDocument(doc)).toThrow(BusinessRuleError);
  });

  it('only takes pictures from the media storage', () => {
    const outside = { ...emptyPageDocument(), elements: [image('a', 'https://evil.example/pixel.png')] };
    expect(() => parsePageDocument(outside)).toThrow(BusinessRuleError);
    const own = { ...emptyPageDocument(), elements: [image('a', imageUrlFor(newImageKey()))] };
    expect(() => parsePageDocument(own)).not.toThrow();
  });

  it('accepts every kind of shape and refuses unknown ones', () => {
    const shape = (kind: string) => ({
      ...frame,
      id: 's',
      type: 'shape' as const,
      shape: kind,
      fill: '#e6177e',
      stroke: '#111114',
      strokeWidth: 0,
      radius: 0,
    });
    for (const kind of ['rect', 'ellipse', 'star', 'heart']) {
      expect(() => parsePageDocument({ ...emptyPageDocument(), elements: [shape(kind)] })).not.toThrow();
    }
    expect(() => parsePageDocument({ ...emptyPageDocument(), elements: [shape('triangle')] })).toThrow(BusinessRuleError);
  });

  it('accepts an entry animation on any element, and pages written before animations existed', () => {
    const animated = { ...text('a'), animation: { type: 'slide-up', duration: 600, delay: 200 } };
    const parsed = parsePageDocument({ ...emptyPageDocument(), elements: [animated, text('b')] });
    expect(parsed.elements[0]).toMatchObject({ animation: { type: 'slide-up', duration: 600, delay: 200 } });
    expect(parsed.elements[1]).not.toHaveProperty('animation');
  });

  it('refuses an unknown animation or one outside the allowed times', () => {
    const withAnimation = (animation: unknown) => ({ ...emptyPageDocument(), elements: [{ ...text('a'), animation }] });
    expect(() => parsePageDocument(withAnimation({ type: 'spin', duration: 600, delay: 0 }))).toThrow(BusinessRuleError);
    expect(() => parsePageDocument(withAnimation({ type: 'fade', duration: 60_000, delay: 0 }))).toThrow(BusinessRuleError);
    expect(() => parsePageDocument(withAnimation({ type: 'fade', duration: 600, delay: -1 }))).toThrow(BusinessRuleError);
    expect(() => parsePageDocument(withAnimation({ type: 'fade', duration: 600, delay: 0, extra: true }))).toThrow(BusinessRuleError);
  });

  it('limits the number of elements and keeps numbers in range', () => {
    const many = { ...emptyPageDocument(), elements: Array.from({ length: 101 }, (_, i) => text(`t${i}`)) };
    expect(() => parsePageDocument(many)).toThrow(BusinessRuleError);
    const huge = { ...emptyPageDocument(), elements: [{ ...text('a'), w: 100_000 }] };
    expect(() => parsePageDocument(huge)).toThrow(BusinessRuleError);
    const notFinite = { ...emptyPageDocument(), elements: [{ ...text('a'), x: Number.NaN }] };
    expect(() => parsePageDocument(notFinite)).toThrow(BusinessRuleError);
  });

  it('accepts gradient and image backgrounds', () => {
    const gradient = {
      ...emptyPageDocument(),
      background: { type: 'gradient', angle: 90, stops: [{ color: '#000', at: 0 }, { color: '#fff', at: 100 }] },
    };
    expect(() => parsePageDocument(gradient)).not.toThrow();
    const url = imageUrlFor(newImageKey());
    const picture = {
      ...emptyPageDocument(),
      background: { type: 'image', url, fit: 'cover', x: 50, y: 50, color: '#000000', opacity: 1 },
    };
    expect(parsePageDocument(picture).background).toMatchObject({ type: 'image', url });
  });

  it('lists each picture the page uses once, background included', () => {
    const shared = imageUrlFor(newImageKey());
    const other = imageUrlFor(newImageKey());
    const doc: PageDocument = {
      ...emptyPageDocument(),
      background: { type: 'image', url: shared, fit: 'cover', x: 50, y: 50, color: '#000000', opacity: 1 },
      elements: [image('a', shared), image('b', other)],
    };
    expect(imageUrlsOf(doc).sort()).toEqual([shared, other].sort());
  });
});
