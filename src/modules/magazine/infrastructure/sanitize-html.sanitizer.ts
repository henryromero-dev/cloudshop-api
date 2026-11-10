import { Injectable } from '@nestjs/common';
import sanitizeHtml from 'sanitize-html';
import { HtmlSanitizer } from '../domain/magazine-page.js';

const COLOR = /^(?:#[0-9a-fA-F]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(?:,\s*(?:0|1|0?\.\d+)\s*)?\))$/;
const ALIGN = /^(?:left|right|center|justify)$/;

const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'h1', 'h2', 'h3', 'blockquote', 'ul', 'ol', 'li', 'a', 'span'],
  allowedAttributes: {
    a: ['href', 'target', 'rel'],
    span: ['style'],
    p: ['style'],
    h1: ['style'],
    h2: ['style'],
    h3: ['style'],
    blockquote: ['style'],
  },
  allowedStyles: { '*': { color: [COLOR], 'text-align': [ALIGN] } },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesAppliedToAttributes: ['href'],
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  transformTags: {
    a: sanitizeHtml.simpleTransform('a', { target: '_blank', rel: 'noopener noreferrer nofollow' }),
  },
};

@Injectable()
export class SanitizeHtmlSanitizer extends HtmlSanitizer {
  public sanitizeRichText(html: string): string {
    return sanitizeHtml(html, OPTIONS);
  }
}
