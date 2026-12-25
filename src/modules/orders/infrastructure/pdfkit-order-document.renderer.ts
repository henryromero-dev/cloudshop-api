import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import {
  OrderDocumentModel,
  OrderDocumentRenderer,
} from '../domain/order-document.js';

const PINK = '#e6177e';
const INK = '#111114';
const MUTED = '#6b6b76';
const LINE = '#d9d9df';
const HEADER_FILL = '#f0f0f2';

const MARGIN = 50;
const PAGE_BOTTOM_RESERVE = 90;
const TABLE_COLUMNS = {
  item: { x: 50, width: 215 },
  quantity: { x: 270, width: 40 },
  unit: { x: 315, width: 65 },
  discount: { x: 385, width: 45 },
  tax: { x: 435, width: 40 },
  total: { x: 480, width: 65 },
};

/**
 * Standard PDF fonts only cover Latin-1; anything else would render as garbage, so it becomes a question mark.
 */
const printable = (value: string): string => value.replace(/[^ -ÿ]/g, '?');

@Injectable()
export class PdfkitOrderDocumentRenderer extends OrderDocumentRenderer {
  public render(model: OrderDocumentModel): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: MARGIN,
        bufferPages: true,
        info: { Title: `Order ${model.orderNumber}`, Author: model.storeName },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      try {
        this.draw(doc, model);
        doc.end();
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  private draw(doc: PDFKit.PDFDocument, model: OrderDocumentModel): void {
    const contentWidth = doc.page.width - MARGIN * 2;

    doc
      .fillColor(PINK)
      .font('Helvetica-Bold')
      .fontSize(26)
      .text(printable(model.storeName.toUpperCase()), MARGIN, MARGIN);
    doc
      .fillColor(INK)
      .fontSize(16)
      .text(printable(`Order ${model.orderNumber}`), MARGIN, MARGIN + 2, {
        width: contentWidth,
        align: 'right',
      });
    doc.fillColor(MUTED).font('Helvetica').fontSize(10);
    doc.text(printable(model.issuedAt), MARGIN, MARGIN + 26, {
      width: contentWidth,
      align: 'right',
    });
    doc.text(printable(`Status: ${model.status}`), MARGIN, MARGIN + 40, {
      width: contentWidth,
      align: 'right',
    });

    doc
      .moveTo(MARGIN, 108)
      .lineTo(MARGIN + contentWidth, 108)
      .strokeColor(LINE)
      .lineWidth(1)
      .stroke();

    const blocksBottom = Math.max(
      this.block(
        doc,
        'Customer',
        [
          model.customer.name,
          model.customer.documentId,
          model.customer.email,
          model.customer.phone,
        ].filter(Boolean),
        50,
        124,
      ),
      this.block(
        doc,
        'Ship to',
        model.shipTo.length ? model.shipTo : ['-'],
        220,
        124,
      ),
      this.block(
        doc,
        `Payment: ${model.payment.method}`,
        model.payment.details.length ? model.payment.details : ['-'],
        390,
        124,
      ),
    );

    let y = this.tableHeader(doc, blocksBottom + 24);
    for (const item of model.items) {
      const nameHeight = doc
        .font('Helvetica')
        .fontSize(10)
        .heightOfString(printable(item.name), {
          width: TABLE_COLUMNS.item.width,
        });
      const rowHeight = nameHeight + 14 + 8;
      if (y + rowHeight > doc.page.height - PAGE_BOTTOM_RESERVE) {
        doc.addPage();
        y = this.tableHeader(doc, MARGIN);
      }
      doc
        .fillColor(INK)
        .font('Helvetica')
        .fontSize(10)
        .text(printable(item.name), TABLE_COLUMNS.item.x, y, {
          width: TABLE_COLUMNS.item.width,
        });
      doc
        .fillColor(MUTED)
        .fontSize(8)
        .text(printable(item.sku), TABLE_COLUMNS.item.x, y + nameHeight + 1, {
          width: TABLE_COLUMNS.item.width,
        });
      doc.fillColor(INK).fontSize(10);
      this.cell(doc, item.quantity, TABLE_COLUMNS.quantity, y);
      this.cell(doc, item.unitPrice, TABLE_COLUMNS.unit, y);
      this.cell(doc, item.discount, TABLE_COLUMNS.discount, y);
      this.cell(doc, item.tax, TABLE_COLUMNS.tax, y);
      this.cell(doc, item.total, TABLE_COLUMNS.total, y);
      y += rowHeight;
      doc
        .moveTo(MARGIN, y - 4)
        .lineTo(MARGIN + contentWidth, y - 4)
        .strokeColor(LINE)
        .lineWidth(0.5)
        .stroke();
    }

    if (
      y + model.totals.length * 18 + 20 >
      doc.page.height - PAGE_BOTTOM_RESERVE
    ) {
      doc.addPage();
      y = MARGIN;
    }
    y += 12;
    for (const row of model.totals) {
      if (row.emphasis) {
        doc
          .moveTo(350, y - 2)
          .lineTo(MARGIN + contentWidth, y - 2)
          .strokeColor(INK)
          .lineWidth(1)
          .stroke();
        y += 4;
      }
      doc
        .fillColor(row.emphasis ? INK : MUTED)
        .font(row.emphasis ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(row.emphasis ? 13 : 10);
      doc.text(printable(row.label), 350, y, { width: 100 });
      doc
        .fillColor(INK)
        .text(printable(row.value), 450, y, { width: 95, align: 'right' });
      y += row.emphasis ? 22 : 18;
    }

    this.footers(doc, model);
  }

  private block(
    doc: PDFKit.PDFDocument,
    title: string,
    lines: string[],
    x: number,
    y: number,
  ): number {
    doc
      .fillColor(MUTED)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text(printable(title.toUpperCase()), x, y, { width: 150 });
    doc.fillColor(INK).font('Helvetica').fontSize(10);
    for (const line of lines) {
      doc.text(printable(line), x, doc.y + 2, { width: 150 });
    }
    return doc.y;
  }

  private tableHeader(doc: PDFKit.PDFDocument, y: number): number {
    doc.rect(MARGIN, y - 4, doc.page.width - MARGIN * 2, 20).fill(HEADER_FILL);
    doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8);
    doc.text('ITEM', TABLE_COLUMNS.item.x + 4, y + 2, {
      width: TABLE_COLUMNS.item.width,
    });
    this.cell(doc, 'QTY', TABLE_COLUMNS.quantity, y + 2);
    this.cell(doc, 'UNIT', TABLE_COLUMNS.unit, y + 2);
    this.cell(doc, 'DISC.', TABLE_COLUMNS.discount, y + 2);
    this.cell(doc, 'TAX', TABLE_COLUMNS.tax, y + 2);
    this.cell(doc, 'TOTAL', TABLE_COLUMNS.total, y + 2);
    return y + 26;
  }

  private cell(
    doc: PDFKit.PDFDocument,
    value: string,
    column: { x: number; width: number },
    y: number,
  ): void {
    doc.text(printable(value), column.x, y, {
      width: column.width,
      align: 'right',
    });
  }

  /**
   * Page numbers and a thank-you line. The bottom margin is zeroed while writing so the footer never spawns an extra page.
   */
  private footers(doc: PDFKit.PDFDocument, model: OrderDocumentModel): void {
    const { start, count } = doc.bufferedPageRange();
    for (let index = start; index < start + count; index += 1) {
      doc.switchToPage(index);
      doc.page.margins.bottom = 0;
      doc.fillColor(MUTED).font('Helvetica').fontSize(8);
      doc.text(
        printable(`Thank you for shopping at ${model.storeName}`),
        MARGIN,
        doc.page.height - 40,
        {
          width: doc.page.width - MARGIN * 2,
          align: 'left',
          lineBreak: false,
        },
      );
      doc.text(
        `Page ${index - start + 1} of ${count}`,
        MARGIN,
        doc.page.height - 40,
        {
          width: doc.page.width - MARGIN * 2,
          align: 'right',
          lineBreak: false,
        },
      );
    }
  }
}
