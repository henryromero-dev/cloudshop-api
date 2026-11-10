import { describe, expect, it } from 'vitest';
import { SanitizeHtmlSanitizer } from './sanitize-html.sanitizer.js';

describe('SanitizeHtmlSanitizer', () => {
  const clean = (html: string) => new SanitizeHtmlSanitizer().sanitizeRichText(html);

  it('keeps the formatting a text block can have', () => {
    const html = '<h2>Title</h2><p style="text-align:center">A <strong>bold</strong>, <em>soft</em> and <u>under</u> line</p><ul><li>one</li></ul>';
    expect(clean(html)).toBe(html);
  });

  it('keeps a colour on a span', () => {
    expect(clean('<span style="color:#ff2d95">pink</span>')).toBe('<span style="color:#ff2d95">pink</span>');
  });

  it('removes scripts, handlers and frames', () => {
    expect(clean('<p onclick="x()">Hi<script>alert(1)</script></p>')).toBe('<p>Hi</p>');
    expect(clean('<iframe src="https://evil.example"></iframe><p>ok</p>')).toBe('<p>ok</p>');
    expect(clean('<img src="x" onerror="alert(1)">')).toBe('');
  });

  it('removes styles other than colour and alignment', () => {
    expect(clean('<p style="position:fixed;top:0;background:url(//evil)">x</p>')).toBe('<p>x</p>');
    expect(clean('<span style="color:red;expression(alert(1))">x</span>')).not.toContain('expression');
  });

  it('only allows http, https and mailto links, always in a new tab', () => {
    expect(clean('<a href="javascript:alert(1)">x</a>')).toBe('<a target="_blank" rel="noopener noreferrer nofollow">x</a>');
    expect(clean('<a href="https://baddies.example/x">x</a>')).toBe(
      '<a href="https://baddies.example/x" target="_blank" rel="noopener noreferrer nofollow">x</a>',
    );
    expect(clean('<a href="//evil.example">x</a>')).not.toContain('evil.example');
  });
});
