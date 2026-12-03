import {jsPDF} from 'jspdf';
import {getStateLabel} from './businessConfig';
import {computeRemainingBalance, roundMoney} from './financeMath';
import type {Business, Sale, SaleItem} from '../types/database';

function formatPdfCurrency(amount: number, currencyCode: string): string {
  const num = roundMoney(amount);
  const abs = Math.abs(num).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${num < 0 ? '-' : ''}${currencyCode} ${abs}`;
}

export function downloadSaleInvoicePdf(params: {
  business: Business;
  sale: Sale;
  items: SaleItem[];
}): void {
  const {business, sale, items} = params;
  const doc = new jsPDF({unit: 'mm', format: 'a4'});
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(business.name, margin, y);

  const docTitle = sale.gst_applied ? 'TAX INVOICE' : 'INVOICE / BILL OF SUPPLY';
  doc.setFontSize(13);
  doc.setTextColor(79, 70, 229);
  doc.text(docTitle, pageWidth - margin, y, {align: 'right'});

  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);

  const bizLines: string[] = [];
  if (business.address) bizLines.push(business.address);
  if (business.state_code) bizLines.push(`State: ${getStateLabel(business.state_code)}`);
  const contactParts = [business.phone, business.email].filter(Boolean);
  if (contactParts.length > 0) bizLines.push(contactParts.join(' | '));
  if (business.gst_registered && business.gstin) {
    bizLines.push(`GSTIN: ${business.gstin}`);
  }

  for (const line of bizLines) {
    doc.text(line.slice(0, 75), margin, y);
    y += 4.2;
  }

  // Invoice meta on right
  let rightY = 22;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Invoice #: ${sale.invoice_number ?? 'DRAFT'}`,
    pageWidth - margin,
    rightY,
    {align: 'right'}
  );
  rightY += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Date: ${sale.sale_date}`, pageWidth - margin, rightY, {align: 'right'});
  rightY += 4.5;
  doc.text(`Status: ${sale.status.toUpperCase()}`, pageWidth - margin, rightY, {align: 'right'});

  y = Math.max(y, rightY) + 4;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  // Bill To
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Bill To:', margin, y);
  y += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(sale.customer_name, margin, y);
  y += 4.2;
  if (sale.customer_state_code) {
    doc.setTextColor(71, 85, 105);
    doc.text(`State: ${getStateLabel(sale.customer_state_code)}`, margin, y);
    y += 4.2;
  }
  if (sale.gst_applied && sale.customer_gstin) {
    doc.setTextColor(71, 85, 105);
    doc.text(`Customer GSTIN: ${sale.customer_gstin}`, margin, y);
    y += 4.2;
  }

  y += 4;

  // Table header
  const colX = sale.gst_applied
    ? {desc: margin, qty: 100, rate: 120, disc: 142, tax: 162, total: pageWidth - margin}
    : {desc: margin, qty: 112, rate: 136, disc: 162, tax: 162, total: pageWidth - margin};

  doc.setFillColor(248, 250, 252);
  doc.rect(margin, y - 4, contentWidth, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text('Item', colX.desc + 1, y);
  doc.text('Qty', colX.qty, y, {align: 'right'});
  doc.text('Rate', colX.rate, y, {align: 'right'});
  doc.text('Disc', colX.disc, y, {align: 'right'});
  if (sale.gst_applied) {
    doc.text('GST', colX.tax, y, {align: 'right'});
  }
  doc.text('Total', colX.total - 1, y, {align: 'right'});

  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);

  for (const item of items) {
    if (y > 255) {
      doc.addPage();
      y = 18;
    }
    const lineDisc = roundMoney(item.line_discount + item.allocated_invoice_discount);
    doc.text(item.description.slice(0, 42), colX.desc + 1, y);
    doc.text(`${item.quantity} ${item.unit}`, colX.qty, y, {align: 'right'});
    doc.text(roundMoney(item.unit_price).toFixed(2), colX.rate, y, {align: 'right'});
    doc.text(lineDisc > 0 ? lineDisc.toFixed(2) : '-', colX.disc, y, {align: 'right'});
    if (sale.gst_applied) {
      doc.text(`${roundMoney(item.tax_amount).toFixed(2)} (${item.tax_rate}%)`, colX.tax, y, {
        align: 'right',
      });
    }
    doc.text(roundMoney(item.line_total).toFixed(2), colX.total - 1, y, {align: 'right'});
    y += 5.5;
  }

  y += 2;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 6;

  // Totals block (right aligned)
  const labelX = 132;
  const valX = pageWidth - margin;
  const cur = business.currency;

  const drawTotalRow = (label: string, val: string, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 10 : 9);
    doc.setTextColor(bold ? 15 : 71, bold ? 23 : 85, bold ? 42 : 105);
    doc.text(label, labelX, y);
    doc.text(val, valX, y, {align: 'right'});
    y += bold ? 5.5 : 4.8;
  };

  drawTotalRow('Subtotal (Excl. Tax)', formatPdfCurrency(sale.subtotal, cur));
  if (sale.discount_total > 0) {
    drawTotalRow('Total Discounts', `-${formatPdfCurrency(sale.discount_total, cur)}`);
  }
  if (sale.gst_applied) {
    if (sale.tax_mode === 'intra_state') {
      drawTotalRow('CGST', formatPdfCurrency(sale.cgst_total, cur));
      drawTotalRow('SGST', formatPdfCurrency(sale.sgst_total, cur));
    } else if (sale.tax_mode === 'inter_state') {
      drawTotalRow('IGST', formatPdfCurrency(sale.igst_total, cur));
    } else {
      drawTotalRow('GST (State Unspecified)', formatPdfCurrency(sale.tax_total, cur));
    }
  }

  doc.setDrawColor(203, 213, 225);
  doc.line(labelX, y - 2, valX, y - 2);
  y += 2;
  drawTotalRow('Grand Total', formatPdfCurrency(sale.grand_total, cur), true);
  drawTotalRow('Paid', formatPdfCurrency(sale.amount_paid, cur));
  if (sale.credited_refund_total > 0) {
    drawTotalRow('Return Credit', formatPdfCurrency(sale.credited_refund_total, cur));
  }
  const balance = computeRemainingBalance(
    sale.grand_total,
    sale.amount_paid,
    sale.credited_refund_total
  );
  drawTotalRow('Balance Due', formatPdfCurrency(balance, cur), true);

  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  if (!sale.gst_applied) {
    doc.text(
      'Non-GST Bill of Supply. Confirm statutory wording with your accountant if required.',
      margin,
      y
    );
    y += 4;
  }
  if (sale.notes) {
    doc.text(`Notes: ${sale.notes.slice(0, 100)}`, margin, y);
    y += 4;
  }
  doc.text('Totals rounded half-up to 2 decimal places per line. Generated by Bizora.', margin, y);

  const fileSlug = (sale.invoice_number ?? `draft-${sale.id.slice(0, 8)}`).replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );
  doc.save(`${fileSlug}.pdf`);
}
