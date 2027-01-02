const PDFDocument = require('pdfkit');
const { summarizePlan, round2 } = require('./plan');

const COMPANY_NAME = 'Noor Eini Corporation';
const PAGE_MARGIN = 36;
const COLORS = {
  ink: '#1a1a1a',
  muted: '#5f5f5f',
  line: '#d9d9d9',
  header: '#1b1b1b',
  panel: '#f4f4f4',
  white: '#ffffff',
  paid: '#1f7a46',
  unpaid: '#9a3412',
  overdue: '#b91c1c'
};

function formatRs(amount) {
  return `Rs ${Number(amount || 0).toLocaleString('en-PK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

function formatDisplayDate(value) {
  if (!value) return '-';
  const [year, month, day] = String(value).split('-').map(Number);
  if (!year || !month || !day) return String(value);
  return new Date(year, month - 1, day).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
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

function contentBox(doc) {
  return {
    left: PAGE_MARGIN,
    right: doc.page.width - PAGE_MARGIN,
    width: doc.page.width - PAGE_MARGIN * 2,
    bottom: doc.page.height - 42
  };
}

function drawPageHeader(doc) {
  const box = contentBox(doc);
  doc.save();
  doc.rect(0, 0, doc.page.width, 86).fill(COLORS.header);
  doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(18)
    .text(COMPANY_NAME, box.left, 22, { width: box.width, lineBreak: false });
  doc.font('Helvetica').fontSize(10).fillColor('#d4d4d4')
    .text('Installment statement', box.left, 48, { width: box.width, lineBreak: false });
  doc.restore();
}

function drawPageFooter(doc, pageNumber) {
  const box = contentBox(doc);
  const y = doc.page.height - 28;
  doc.save();
  doc.moveTo(box.left, y - 8).lineTo(box.right, y - 8).strokeColor(COLORS.line).stroke();
  doc.font('Helvetica').fontSize(8).fillColor(COLORS.muted)
    .text(`${COMPANY_NAME}  |  Customer copy`, box.left, y, { width: box.width - 70, lineBreak: false });
  doc.text(`Page ${pageNumber}`, box.left, y, { width: box.width, align: 'right', lineBreak: false });
  doc.restore();
}

function ensureSpace(doc, needed, pageState) {
  if (doc.y + needed <= contentBox(doc).bottom) return;
  drawPageFooter(doc, pageState.pageNumber);
  doc.addPage();
  pageState.pageNumber += 1;
  drawPageHeader(doc);
  doc.y = 104;
}

function drawSectionTitle(doc, title) {
  const box = contentBox(doc);
  const y = doc.y;
  doc.font('Helvetica-Bold').fontSize(11).fillColor(COLORS.ink)
    .text(title, box.left, y, { width: box.width });
  doc.y = y + 18;
}

function drawInfoPair(doc, label, value, x, y, width) {
  doc.font('Helvetica').fontSize(8).fillColor(COLORS.muted)
    .text(label, x, y, { width });
  doc.font('Helvetica-Bold').fontSize(10).fillColor(COLORS.ink)
    .text(String(value), x, y + 12, { width });
}

function drawSummaryCard(doc, label, value, x, y, width, valueColor = COLORS.ink) {
  doc.roundedRect(x, y, width, 52, 6).fill(COLORS.panel);
  doc.font('Helvetica').fontSize(8).fillColor(COLORS.muted)
    .text(label, x + 10, y + 10, { width: width - 20 });
  doc.font('Helvetica-Bold').fontSize(11).fillColor(valueColor)
    .text(value, x + 10, y + 26, { width: width - 20 });
}

function thisMonthMessage(summary) {
  if (!summary.dueThisMonth.length) {
    return 'No installment is due this month.';
  }

  const unpaid = summary.dueThisMonth.filter((entry) => !entry.paid);
  if (!unpaid.length) {
    return 'This month installment is paid.';
  }
  if (summary.overdue.length) {
    return 'This month installment is unpaid, and one or more installments are overdue.';
  }
  return 'This month installment is still unpaid.';
}

function scheduleStatus(entry, todayIso) {
  if (entry.paid) return { text: 'Paid', color: COLORS.paid };
  if (entry.date < todayIso) return { text: 'Overdue', color: COLORS.overdue };
  return { text: 'Unpaid', color: COLORS.unpaid };
}

function drawScheduleHeader(doc, columns) {
  const box = contentBox(doc);
  const y = doc.y;
  doc.rect(box.left, y, box.width, 20).fill(COLORS.header);
  doc.font('Helvetica-Bold').fontSize(8).fillColor(COLORS.white);
  columns.forEach((column) => {
    doc.text(column.label, column.x, y + 6, {
      width: column.width,
      align: column.align || 'left',
      lineBreak: false
    });
  });
  doc.y = y + 24;
}

function drawScheduleTable(doc, client, summary, pageState) {
  const box = contentBox(doc);
  const columns = [
    { key: 'no', label: 'No.', x: box.left + 8, width: 36, align: 'left' },
    { key: 'due', label: 'Due date', x: box.left + 48, width: 110, align: 'left' },
    { key: 'amount', label: 'Amount', x: box.left + 162, width: 120, align: 'right' },
    { key: 'status', label: 'Status', x: box.left + 300, width: 90, align: 'left' },
    { key: 'paidOn', label: 'Paid on', x: box.left + 396, width: box.width - 404, align: 'left' }
  ];

  ensureSpace(doc, 48, pageState);
  drawSectionTitle(doc, 'Payment schedule');
  drawScheduleHeader(doc, columns);

  client.schedule.forEach((entry, index) => {
    if (doc.y + 20 > box.bottom) {
      drawPageFooter(doc, pageState.pageNumber);
      doc.addPage();
      pageState.pageNumber += 1;
      drawPageHeader(doc);
      doc.y = 104;
      drawSectionTitle(doc, 'Payment schedule continued');
      drawScheduleHeader(doc, columns);
    }

    const rowY = doc.y;
    if (index % 2 === 0) {
      doc.rect(box.left, rowY - 3, box.width, 18).fill('#fafafa');
    }

    const status = scheduleStatus(entry, summary.todayIso);
    const values = {
      no: String(entry.installment),
      due: formatDisplayDate(entry.date),
      amount: formatRs(round2(entry.amount)),
      status: status.text,
      paidOn: formatDisplayDate(entry.paidAt)
    };

    columns.forEach((column) => {
      doc.font(column.key === 'status' ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(8)
        .fillColor(column.key === 'status' ? status.color : COLORS.ink)
        .text(values[column.key], column.x, rowY, {
          width: column.width,
          align: column.align || 'left',
          lineBreak: false
        });
    });
    doc.y = rowY + 18;
  });
}

function buildInvoicePdf(client) {
  const summary = summarizePlan(client);
  const doc = new PDFDocument({ size: 'A4', margin: 0 });
  const chunks = [];
  const pageState = { pageNumber: 1 };
  const box = contentBox(doc);

  doc.on('data', (chunk) => chunks.push(chunk));

  drawPageHeader(doc);
  doc.y = 104;

  const metaY = doc.y;
  doc.font('Helvetica').fontSize(9).fillColor(COLORS.muted)
    .text(`Statement month: ${summary.monthLabel}`, box.left, metaY, { width: box.width / 2 });
  doc.text(`Date: ${formatDisplayDate(summary.todayIso)}`, box.left, metaY, {
    width: box.width,
    align: 'right'
  });
  doc.y = metaY + 22;

  drawSectionTitle(doc, 'Customer and plan');
  const infoTop = doc.y;
  doc.roundedRect(box.left, infoTop, box.width, 78, 6).fill(COLORS.panel);
  const colWidth = (box.width - 36) / 2;
  drawInfoPair(doc, 'Customer name', client.customer, box.left + 12, infoTop + 12, colWidth);
  drawInfoPair(doc, 'Item', client.item, box.left + 24 + colWidth, infoTop + 12, colWidth);
  drawInfoPair(doc, 'Purchase date', formatDisplayDate(client.purchaseDate), box.left + 12, infoTop + 44, colWidth);
  drawInfoPair(
    doc,
    'Plan',
    `${client.months} months, payment day ${client.dueDay || 10}`,
    box.left + 24 + colWidth,
    infoTop + 44,
    colWidth
  );
  doc.y = infoTop + 92;

  drawSectionTitle(doc, 'This month');
  doc.font('Helvetica').fontSize(9).fillColor(COLORS.ink)
    .text(thisMonthMessage(summary), box.left, doc.y, { width: box.width });
  doc.y += 16;

  const unpaidThisMonthAmount = round2(
    summary.dueThisMonth.filter((entry) => !entry.paid).reduce((sum, entry) => sum + entry.amount, 0)
  );
  const cardGap = 10;
  const cardWidth = (box.width - cardGap * 2) / 3;
  const cardTop = doc.y;
  drawSummaryCard(doc, 'Due this month', formatRs(
    round2(summary.dueThisMonth.reduce((sum, entry) => sum + entry.amount, 0))
  ), box.left, cardTop, cardWidth);
  drawSummaryCard(doc, 'Paid this month', formatRs(summary.paidThisMonthAmount), box.left + cardWidth + cardGap, cardTop, cardWidth, COLORS.paid);
  drawSummaryCard(
    doc,
    'Still unpaid this month',
    formatRs(unpaidThisMonthAmount),
    box.left + (cardWidth + cardGap) * 2,
    cardTop,
    cardWidth,
    unpaidThisMonthAmount > 0 ? COLORS.unpaid : COLORS.paid
  );
  doc.y = cardTop + 66;

  drawSectionTitle(doc, 'Account summary');
  const summaryTop = doc.y;
  doc.roundedRect(box.left, summaryTop, box.width, 118, 6).lineWidth(1).strokeColor(COLORS.line).stroke();
  const summaryItems = [
    ['Total price', formatRs(client.price)],
    ['Advance paid', formatRs(client.advance)],
    ['Interest', `${client.interestRate}%  (${formatRs(client.interestAmount)})`],
    ['Total amount to pay', formatRs(client.totalPayable)],
    ['Monthly installment', formatRs(client.perMonth)],
    ['Paid so far', `${summary.paidCount} of ${client.months}  (${formatRs(summary.paidAmount)})`],
    ['Remaining balance', `${summary.remainingCount} remaining  (${formatRs(summary.remainingAmount)})`],
    ['Next payment', summary.nextDue
      ? `${formatDisplayDate(summary.nextDue.date)}  (${formatRs(summary.nextDue.amount)})`
      : 'Plan completed']
  ];
  summaryItems.forEach((item, index) => {
    const column = index % 2;
    const row = Math.floor(index / 2);
    const x = box.left + 12 + column * (colWidth + 12);
    const y = summaryTop + 10 + row * 26;
    drawInfoPair(doc, item[0], item[1], x, y, colWidth);
  });
  doc.y = summaryTop + 132;

  if (summary.overdue.length) {
    doc.font('Helvetica-Bold').fontSize(9).fillColor(COLORS.overdue)
      .text(`Overdue installments: ${summary.overdue.length}`, box.left, doc.y, { width: box.width });
    doc.y += 16;
  }

  drawScheduleTable(doc, client, summary, pageState);
  drawPageFooter(doc, pageState.pageNumber);
  doc.end();

  return new Promise((resolve, reject) => {
    doc.on('end', () => resolve({ buffer: Buffer.concat(chunks), summary }));
    doc.on('error', reject);
  });
}

module.exports = { buildInvoicePdf, invoiceFileName, COMPANY_NAME };
