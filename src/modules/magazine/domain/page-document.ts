import { z } from 'zod';
import { imageKeyFrom } from '../../../common/domain/media.js';
import { BusinessRuleError } from '../../../common/errors/domain.errors.js';

export const DOCUMENT_VERSION = 1;
export const MAX_ELEMENTS = 100;
export const MAX_TEXT_LENGTH = 20_000;

const hexColor = z.string().regex(/^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, 'must be a hex colour');
const mediaUrl = z
  .string()
  .max(300)
  .refine((url) => imageKeyFrom(url) !== null, 'must be an image uploaded through the media endpoint');
const between = (min: number, max: number) => z.number().min(min).max(max);

const background = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('color'), color: hexColor }),
  z.strictObject({
    type: z.literal('gradient'),
    angle: between(0, 360),
    stops: z.array(z.strictObject({ color: hexColor, at: between(0, 100) })).min(2).max(6),
  }),
  z.strictObject({
    type: z.literal('image'),
    url: mediaUrl,
    fit: z.enum(['cover', 'contain']),
    x: between(0, 100),
    y: between(0, 100),
    color: hexColor,
    opacity: between(0, 1),
  }),
]);

export const ANIMATION_TYPES = ['none', 'fade', 'slide-up', 'slide-down', 'slide-left', 'slide-right', 'zoom'] as const;

const animation = z.strictObject({
  type: z.enum(ANIMATION_TYPES),
  duration: between(100, 3000),
  delay: between(0, 5000),
});

const frame = {
  id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
  name: z.string().max(60).optional(),
  x: between(-100, 200),
  y: between(-100, 200),
  w: between(0.1, 300),
  h: between(0.1, 300),
  rotation: between(-360, 360),
  opacity: between(0, 1),
  locked: z.boolean(),
  hidden: z.boolean(),
  animation: animation.optional(),
};

const textElement = z.strictObject({
  ...frame,
  type: z.literal('text'),
  html: z.string().max(MAX_TEXT_LENGTH),
  fontFamily: z.string().regex(/^[A-Za-z0-9 _-]{1,60}$/),
  fontSize: between(0.5, 60),
  color: hexColor,
  align: z.enum(['left', 'center', 'right', 'justify']),
  lineHeight: between(0.6, 3),
  letterSpacing: between(-0.2, 1),
});

const imageElement = z.strictObject({
  ...frame,
  type: z.literal('image'),
  url: mediaUrl,
  alt: z.string().max(200),
  fit: z.enum(['cover', 'contain']),
  radius: between(0, 50),
});

const shapeElement = z.strictObject({
  ...frame,
  type: z.literal('shape'),
  shape: z.enum(['rect', 'ellipse', 'star', 'heart']),
  fill: hexColor,
  stroke: hexColor,
  strokeWidth: between(0, 20),
  radius: between(0, 50),
});

const pageElement = z.discriminatedUnion('type', [textElement, imageElement, shapeElement]);

export const pageDocumentSchema = z
  .strictObject({
    version: z.literal(DOCUMENT_VERSION),
    ratio: between(0.5, 2),
    background,
    elements: z.array(pageElement).max(MAX_ELEMENTS),
  })
  .refine((doc) => new Set(doc.elements.map((element) => element.id)).size === doc.elements.length, {
    message: 'element ids must be unique',
    path: ['elements'],
  });

export type PageDocument = z.infer<typeof pageDocumentSchema>;
export type PageElement = PageDocument['elements'][number];
export type TextElement = Extract<PageElement, { type: 'text' }>;

export function emptyPageDocument(): PageDocument {
  return { version: DOCUMENT_VERSION, ratio: 0.75, background: { type: 'color', color: '#ffffff' }, elements: [] };
}

export function parsePageDocument(input: unknown): PageDocument {
  const result = pageDocumentSchema.safeParse(input);
  if (result.success) {
    return result.data;
  }
  const problems = result.error.issues
    .slice(0, 3)
    .map((issue) => `${issue.path.join('.') || 'document'}: ${issue.message}`)
    .join('; ');
  throw new BusinessRuleError(`The page is not valid (${problems})`, 'invalid_page_document');
}

export function imageUrlsOf(doc: PageDocument): string[] {
  const urls = new Set<string>();
  if (doc.background.type === 'image') {
    urls.add(doc.background.url);
  }
  for (const element of doc.elements) {
    if (element.type === 'image') {
      urls.add(element.url);
    }
  }
  return [...urls];
}
