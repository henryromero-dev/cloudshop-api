import { describe, expect, it } from 'vitest';
import { OrderDocumentModel } from '../domain/order-document.js';
import { PdfkitOrderDocumentRenderer } from './pdfkit-order-document.renderer.js';

const model = (itemCount: number): OrderDocumentModel => ({
  storeName: 'Baddies',
  orderNumber: 'BD-1001',
  issuedAt: 'Nov 4, 2026, 4:30 PM UTC',
  status: 'Paid',
  customer: {
    name: 'Zoë Buyer',
    email: 'zoe@example.com',
    phone: '+1 555 0000',
    documentId: 'V12345678',
  },
  shipTo: ['Zoë Buyer', '1 Main St', '73301 Austin', 'US'],
  payment: { method: 'PayPal', details: ['Transaction TX-123'] },
  items: Array.from({ length: itemCount }, (_, index) => ({
    name: `Item number ${index + 1} with a fairly long descriptive name that wraps`,
    sku: `SKU-${index + 1}`,
    quantity: '1',
    unitPrice: '$10.00',
    discount: '0%',
    tax: '10%',
    total: '$11.00',
  })),
  totals: [
    { label: 'Subtotal', value: '$10.00', emphasis: false },
    { label: 'Total', value: '$11.00', emphasis: true },
  ],
});

const pageCount = (pdf: Buffer): number =>
  (pdf.toString('latin1').match(/\/Type \/Page\b(?!s)/g) ?? []).length;

const renderer = new PdfkitOrderDocumentRenderer();

describe('PdfkitOrderDocumentRenderer', () => {
  it('produces a valid single-page PDF for a short order', async () => {
    const pdf = await renderer.render(model(3));

    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.subarray(-6).toString()).toContain('%%EOF');
    expect(pageCount(pdf)).toBe(1);
  });

  it('flows long orders onto more pages instead of overflowing', async () => {
    const pdf = await renderer.render(model(70));

    expect(pageCount(pdf)).toBeGreaterThanOrEqual(3);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('survives characters the standard fonts cannot draw', async () => {
    const pdf = await renderer.render({
      ...model(1),
      customer: { name: '山田 太郎 🚀', email: 'x@y.z', phone: '1', documentId: 'V12345678' },
    });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
