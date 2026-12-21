import PDFDocument from 'pdfkit';
import type { LicenseTerms } from '../src/types';

export interface ReceiptPdfInput {
  receiptNumber: string;
  orderNumber: string;
  issuedAt: string;
  customerName: string;
  customerEmail: string;
  productName: string;
  productType: string;
  quantity: number;
  subtotalUsd: number;
  discountUsd: number;
  taxUsd: number;
  totalUsd: number;
  currency: string;
  paymentMethod: string;
  paymentStatus: string;
  transactionReference: string;
  supportEmail: string;
  itemCategory: 'beat_license' | 'service';
  serviceStatus?: string;
}

export function buildReceiptPdfBuffer(input: ReceiptPdfInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 54 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Light editorial background optimized for digital viewing & printing
    doc.rect(0, 0, doc.page.width, doc.page.height).fill('#FAFAFA');

    // Top structural bar
    doc.rect(54, 48, doc.page.width - 108, 3).fill('#050505');

    doc.fillColor('#050505').font('Helvetica-Bold').fontSize(20).text('prod.dil0', 54, 66);
    doc
      .fillColor('#555555')
      .font('Helvetica')
      .fontSize(9)
      .text('INDEPENDENT MUSIC PRODUCTION & LICENSING', 54, 90);

    doc
      .fillColor('#050505')
      .font('Helvetica-Bold')
      .fontSize(12)
      .text('PURCHASE RECEIPT', 360, 68, { align: 'right', width: 181 });
    doc
      .fillColor('#666666')
      .font('Helvetica')
      .fontSize(9)
      .text(`Receipt No: ${input.receiptNumber}`, 360, 86, { align: 'right', width: 181 });

    // Confirmation headline
    doc.moveTo(54, 118).lineTo(doc.page.width - 54, 118).strokeColor('#E0E0E0').lineWidth(1).stroke();
    doc.fillColor('#050505').font('Helvetica-Bold').fontSize(15).text('Thank you for your purchase.', 54, 136);
    doc
      .fillColor('#444444')
      .font('Helvetica')
      .fontSize(10)
      .text('Your order has been successfully confirmed.', 54, 158);

    // Order metadata grid
    const metaTop = 190;
    doc.rect(54, metaTop, doc.page.width - 108, 108).fill('#F2F2F2');
    doc.fillColor('#555555').font('Helvetica-Bold').fontSize(8);
    doc.text('ORDER NUMBER', 70, metaTop + 14);
    doc.text('PURCHASE DATE (UTC)', 240, metaTop + 14);
    doc.text('PAYMENT STATUS', 410, metaTop + 14);

    doc.fillColor('#050505').font('Helvetica-Bold').fontSize(10);
    doc.text(input.orderNumber, 70, metaTop + 28);
    doc.font('Helvetica').text(new Date(input.issuedAt).toUTCString(), 240, metaTop + 28, { width: 155 });
    doc.font('Helvetica-Bold').text(input.paymentStatus.toUpperCase(), 410, metaTop + 28);

    doc.fillColor('#555555').font('Helvetica-Bold').fontSize(8);
    doc.text('BILLED TO', 70, metaTop + 62);
    doc.text('PAYMENT METHOD & REFERENCE', 240, metaTop + 62);

    doc.fillColor('#050505').font('Helvetica').fontSize(9.5);
    doc.text(`${input.customerName}\n${input.customerEmail}`, 70, metaTop + 76, { width: 160 });
    doc.text(
      `${input.paymentMethod === 'paypal' ? 'PayPal' : 'Local Demo Simulation'}\nRef: ${input.transactionReference}`,
      240,
      metaTop + 76,
      { width: 290 },
    );

    // Line items table
    const tableTop = 326;
    doc.fillColor('#555555').font('Helvetica-Bold').fontSize(8);
    doc.text('PRODUCT / ITEM', 54, tableTop);
    doc.text('LICENSE / SERVICE TYPE', 250, tableTop);
    doc.text('QTY', 405, tableTop, { width: 35, align: 'right' });
    doc.text('AMOUNT', 450, tableTop, { width: 91, align: 'right' });
    doc.moveTo(54, tableTop + 14).lineTo(doc.page.width - 54, tableTop + 14).strokeColor('#050505').lineWidth(1).stroke();

    const rowTop = tableTop + 26;
    doc.fillColor('#050505').font('Helvetica-Bold').fontSize(10).text(input.productName, 54, rowTop, { width: 185 });
    doc.font('Helvetica').fontSize(9.5).text(input.productType, 250, rowTop, { width: 145 });
    doc.text(String(input.quantity), 405, rowTop, { width: 35, align: 'right' });
    doc.font('Helvetica-Bold').text(`$${input.subtotalUsd.toFixed(2)} ${input.currency}`, 450, rowTop, {
      width: 91,
      align: 'right',
    });

    doc.moveTo(54, rowTop + 34).lineTo(doc.page.width - 54, rowTop + 34).strokeColor('#E0E0E0').lineWidth(1).stroke();

    // Totals
    let totY = rowTop + 50;
    doc.fillColor('#555555').font('Helvetica').fontSize(9.5);
    doc.text('Subtotal', 360, totY);
    doc.text(`$${input.subtotalUsd.toFixed(2)} ${input.currency}`, 450, totY, { width: 91, align: 'right' });
    totY += 18;
    if (input.discountUsd > 0) {
      doc.text('Discount', 360, totY);
      doc.text(`-$${input.discountUsd.toFixed(2)} ${input.currency}`, 450, totY, { width: 91, align: 'right' });
      totY += 18;
    }
    if (input.taxUsd > 0) {
      doc.text('Applicable Taxes', 360, totY);
      doc.text(`$${input.taxUsd.toFixed(2)} ${input.currency}`, 450, totY, { width: 91, align: 'right' });
      totY += 18;
    }

    doc.moveTo(360, totY + 4).lineTo(doc.page.width - 54, totY + 4).strokeColor('#050505').lineWidth(1).stroke();
    doc.fillColor('#050505').font('Helvetica-Bold').fontSize(11);
    doc.text('Total Amount Paid', 360, totY + 12);
    doc.text(`$${input.totalUsd.toFixed(2)} ${input.currency}`, 450, totY + 12, { width: 91, align: 'right' });
    const totTop = totY - 52;

    // Fulfillment instructions
    const notesTop = totTop + 112;
    doc.rect(54, notesTop, doc.page.width - 108, 105).strokeColor('#D4D4D4').lineWidth(1).stroke();
    doc.fillColor('#050505').font('Helvetica-Bold').fontSize(9.5);
    if (input.itemCategory === 'beat_license') {
      doc.text('DIGITAL DELIVERY & LICENSE ACCESS', 70, notesTop + 14);
      doc
        .fillColor('#444444')
        .font('Helvetica')
        .fontSize(9)
        .text(
          'Your untagged MP3, untagged WAV, trackout stems ZIP, and executed PDF license agreement are available via your secure prod.dil0 order page. Download links are time-limited for security and can be regenerated anytime using your order number and email address.',
          70,
          notesTop + 32,
          { width: doc.page.width - 140, lineGap: 3 },
        );
    } else {
      doc.text('SERVICE WORKFLOW & NEXT STEPS', 70, notesTop + 14);
      doc
        .fillColor('#444444')
        .font('Helvetica')
        .fontSize(9)
        .text(
          `Current Status: ${input.serviceStatus || 'Payment Confirmed'}\nSubmit or manage your stems, reference tracks, and creative instructions on your prod.dil0 order tracking page. Final deliverables are uploaded upon project completion.`,
          70,
          notesTop + 32,
          { width: doc.page.width - 140, lineGap: 3 },
        );
    }

    // Disclaimer & closing
    const footerTop = 700;
    doc
      .fillColor('#777777')
      .font('Helvetica')
      .fontSize(8)
      .text(
        `This document is a commercial purchase confirmation issued by prod.dil0 and is not a statutory VAT/fiscal tax invoice. Support: ${input.supportEmail}`,
        54,
        footerTop,
        { width: doc.page.width - 108 },
      );

    doc
      .fillColor('#050505')
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .text('Thank you for supporting independent music.\nprod.dil0', 54, footerTop + 36);

    doc.end();
  });
}

export interface LicensePdfInput {
  orderNumber: string;
  effectiveDate: string;
  licenseName: string;
  licenseVersion: number;
  priceUsd: number;
  customerName: string;
  customerEmail: string;
  beatTitle: string;
  bpm: number;
  musicalKey: string;
  terms: LicenseTerms;
  contractTemplate: string;
}

export function renderContractText(input: LicensePdfInput): string {
  const map: Record<string, string> = {
    '{{ORDER_NUMBER}}': input.orderNumber,
    '{{EFFECTIVE_DATE}}': new Date(input.effectiveDate).toUTCString(),
    '{{LICENSE_VERSION}}': String(input.licenseVersion),
    '{{CUSTOMER_NAME}}': input.customerName,
    '{{CUSTOMER_EMAIL}}': input.customerEmail,
    '{{BEAT_TITLE}}': input.beatTitle,
    '{{BPM}}': String(input.bpm),
    '{{MUSICAL_KEY}}': input.musicalKey,
    '{{LICENSE_NAME}}': input.licenseName,
    '{{PRICE_USD}}': input.priceUsd.toFixed(2),
    '{{AUDIO_STREAMS_LIMIT}}': input.terms.audio_streams_limit,
    '{{DISTRIBUTED_COPIES_LIMIT}}': input.terms.distributed_copies_limit,
    '{{MONETIZED_MUSIC_VIDEOS_LIMIT}}': input.terms.monetized_music_videos_limit,
    '{{MUSIC_VIDEO_VIEWS_LIMIT}}': input.terms.music_video_views_limit,
    '{{LICENSE_TERM_YEARS}}': input.terms.license_term_years,
    '{{PRODUCER_CREDIT}}': input.terms.producer_credit,
    '{{PERFORMANCE_RIGHTS}}': input.terms.performance_rights,
    '{{BROADCASTING_RIGHTS}}': input.terms.broadcasting_rights,
    '{{PUBLISHING_SPLITS}}': input.terms.publishing_splits,
    '{{ROYALTY_OBLIGATIONS}}': input.terms.royalty_obligations,
    '{{RENEWAL_CONDITIONS}}': input.terms.renewal_conditions,
    '{{CONTENT_ID_POLICY}}': input.terms.content_id_policy,
    '{{RESALE_PROHIBITION}}': input.terms.resale_prohibition,
    '{{STEM_REDISTRIBUTION_PROhibition}}': input.terms.stem_redistribution_prohibition,
    '{{STEM_REDISTRIBUTION_PROHIBITION}}': input.terms.stem_redistribution_prohibition,
    '{{TRANSFER_PROHIBITION}}': input.terms.transfer_prohibition,
    '{{OWNERSHIP_CLAUSE}}': input.terms.ownership_clause,
    '{{PRIOR_LEASES_CLAUSE}}':
      input.terms.prior_leases_clause ||
      'Prior non-exclusive leases remain valid under their original issued terms.',
  };

  let text = input.contractTemplate;
  for (const [token, val] of Object.entries(map)) {
    text = text.split(token).join(val);
  }
  return text;
}

export function buildLicensePdfBuffer(input: LicensePdfInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 54 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.rect(0, 0, doc.page.width, doc.page.height).fill('#FFFFFF');
    doc.rect(54, 46, doc.page.width - 108, 3).fill('#050505');

    doc.fillColor('#050505').font('Helvetica-Bold').fontSize(18).text('prod.dil0', 54, 60);
    doc
      .fillColor('#555555')
      .font('Helvetica')
      .fontSize(9)
      .text(`INSTRUMENTAL LICENSE AGREEMENT · ${input.licenseName.toUpperCase()}`, 54, 82);

    doc
      .fillColor('#050505')
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text(`Order #${input.orderNumber}`, 360, 64, { align: 'right', width: 181 });

    doc.moveTo(54, 104).lineTo(doc.page.width - 54, 104).strokeColor('#DCDCDC').lineWidth(1).stroke();

    const bodyText = renderContractText(input);
    doc
      .fillColor('#181818')
      .font('Helvetica')
      .fontSize(9.5)
      .text(bodyText, 54, 122, { width: doc.page.width - 108, lineGap: 3.5 });

    doc.moveDown(1.5);
    doc
      .fillColor('#050505')
      .font('Helvetica-Bold')
      .fontSize(9)
      .text('ELECTRONIC ACCEPTANCE RECORD', { continued: false });
    doc
      .fillColor('#444444')
      .font('Helvetica')
      .fontSize(8.5)
      .text(
        `Accepted electronically by ${input.customerName} (${input.customerEmail}) at checkout on ${new Date(
          input.effectiveDate,
        ).toUTCString()}. Producer: prod.dil0.`,
      );

    doc.end();
  });
}
