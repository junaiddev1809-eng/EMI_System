const PDFDocument = require('pdfkit');
const { summarizePlan, round2 } = require('./plan');

function formatRs(amount) {
  return `Rs ${Number(amount).toLocaleString('en-PK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

function safeFilePart(value) {
  return String(value || 'client')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'client';
}

function invoiceFileName(client, summary) {
  return `invoice-${safeFilePart(client.customer)}-${summary.currentMonth}.pdf`;
}

function drawLabelValue(doc, label, value, x, y, width) {
  doc.font('Helvetica').fontSize(9).fillColor('#64748b').text(label, x, y, { width });
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#0f172a').text(String(value), x, y + 12, { width });
}

function buildInvoicePdf(client) {
  const summary = summarizePlan(client);
  const doc = new PDFDocument({ size: 'A4', margin: 48 });
  const chunks = [];

  doc.on('data', (chunk) => chunks.push(chunk));

  const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;

  doc.font('Helvetica-Bold').fontSize(20).fillColor('#0f172a').text('Installment Invoice');
  doc.font('Helvetica').fontSize(10).fillColor('#475569').text('Installment Manager V2');
  doc.moveDown(0.4);
  doc.fontSize(10).fillColor('#334155').text(`Statement month: ${summary.monthLabel}`);
  doc.text(`Generated: ${summary.todayIso}`);
  doc.moveDown();

  doc.font('Helvetica-Bold').fontSize(13).fillColor('#0f172a').text('Customer');
  doc.font('Helvetica').fontSize(11).text(client.customer);
  doc.text(`Item: ${client.item}`);
  doc.text(`Purchase date: ${client.purchaseDate}`);
  doc.moveDown();

  const boxTop = doc.y;
  drawLabelValue(doc, 'Price', formatRs(client.price), 48, boxTop, 150);
  drawLabelValue(doc, 'Advance', formatRs(client.advance), 210, boxTop, 150);
  drawLabelValue(doc, 'Interest', `${client.interestRate}% (${formatRs(client.interestAmount)})`, 372, boxTop, 170);
  doc.y = boxTop + 40;
  const secondTop = doc.y;
  drawLabelValue(doc, 'Total payable', formatRs(client.totalPayable), 48, secondTop, 150);
  drawLabelValue(doc, 'Monthly EMI', formatRs(client.perMonth), 210, secondTop, 150);
  drawLabelValue(doc, 'Due day', String(client.dueDay), 372, secondTop, 170);
  doc.y = secondTop + 48;

  doc.font('Helvetica-Bold').fontSize(13).fillColor('#0f172a').text('This month');
  doc.moveDown(0.3);
  doc.font('Helvetica').fontSize(11).fillColor('#0f172a');

  if (summary.dueThisMonth.length === 0) {
    doc.text('No installment is due this month.');
  } else {
    for (const entry of summary.dueThisMonth) {
      const state = entry.paid ? `Paid${entry.paidAt ? ` on ${entry.paidAt}` : ''}` : 'Unpaid';
      doc.text(`EMI #${entry.installment} due ${entry.date}: ${formatRs(entry.amount)} — ${state}`);
    }
  }

  doc.moveDown(0.4);
  doc.text(`Paid this month: ${formatRs(summary.paidThisMonthAmount)} (${summary.paidThisMonth.length} EMI)`);
  if (summary.paidThisMonth.length) {
    for (const entry of summary.paidThisMonth) {
      doc.text(`  • EMI #${entry.installment}  ${formatRs(entry.amount)}  paid ${entry.paidAt || '-'}`);
    }
  }

  doc.moveDown();
  doc.font('Helvetica-Bold').fontSize(13).text('Balance');
  doc.moveDown(0.3);
  doc.font('Helvetica').fontSize(11);
  doc.text(`Paid: ${summary.paidCount}/${client.months}  (${formatRs(summary.paidAmount)})`);
  doc.text(`Remaining: ${summary.remainingCount} EMI  (${formatRs(summary.remainingAmount)})`);
  if (summary.nextDue) {
    doc.text(`Next due: EMI #${summary.nextDue.installment} on ${summary.nextDue.date} — ${formatRs(summary.nextDue.amount)}`);
  } else {
    doc.text('Next due: Plan completed');
  }
  if (summary.overdue.length) {
    doc.fillColor('#b91c1c').text(`Overdue: ${summary.overdue.length} EMI`);
    doc.fillColor('#0f172a');
  }

  doc.moveDown();
  doc.font('Helvetica-Bold').fontSize(13).text('Schedule');
  doc.moveDown(0.4);

  const cols = [40, 90, 90, 110, 140];
  const headers = ['#', 'Due', 'Amount', 'Status', 'Paid on'];
  let x = 48;
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#334155');
  headers.forEach((header, i) => {
    doc.text(header, x, doc.y, { width: cols[i], continued: i < headers.length - 1 });
    x += cols[i];
  });
  doc.moveDown(0.4);
  doc.moveTo(48, doc.y).lineTo(48 + pageWidth, doc.y).strokeColor('#cbd5e1').stroke();
  doc.moveDown(0.3);

  doc.font('Helvetica').fontSize(9).fillColor('#0f172a');
  for (const entry of client.schedule) {
    if (doc.y > doc.page.height - 64) {
      doc.addPage();
    }
    const rowY = doc.y;
    const values = [
      String(entry.installment),
      entry.date,
      formatRs(round2(entry.amount)),
      entry.paid ? 'Paid' : 'Unpaid',
      entry.paidAt || '-'
    ];
    let colX = 48;
    values.forEach((value, i) => {
      doc.text(value, colX, rowY, { width: cols[i] });
      colX += cols[i];
    });
    doc.y = rowY + 16;
  }

  doc.end();

  return new Promise((resolve, reject) => {
    doc.on('end', () => resolve({ buffer: Buffer.concat(chunks), summary }));
    doc.on('error', reject);
  });
}

module.exports = { buildInvoicePdf, invoiceFileName };
