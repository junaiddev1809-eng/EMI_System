const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  generateSchedule,
  validatePlanInput,
  buildPlanData,
  preservePaidInstallments,
  summarizePlan,
  round2
} = require('../lib/plan');
const { invoiceFileName, buildInvoicePdf, COMPANY_NAME } = require('../lib/invoicePdf');

describe('validatePlanInput', () => {
  it('accepts a valid plan', () => {
    const result = validatePlanInput({
      customer: ' Ali ',
      item: ' Phone ',
      purchaseDate: '2026-03-05',
      price: 100000,
      advance: 10000,
      interestRate: 10,
      months: 12
    });
    assert.equal(result.error, undefined);
    assert.equal(result.values.customer, 'Ali');
    assert.equal(result.values.item, 'Phone');
  });

  it('rejects fractional months and advance above price', () => {
    assert.equal(
      validatePlanInput({
        customer: 'Ali',
        item: 'Phone',
        purchaseDate: '2026-03-05',
        price: 1000,
        months: 12.5
      }).error,
      'Invalid months'
    );
    assert.equal(
      validatePlanInput({
        customer: 'Ali',
        item: 'Phone',
        purchaseDate: '2026-03-05',
        price: 1000,
        advance: 1200,
        months: 6
      }).error,
      'Advance cannot be greater than price'
    );
  });
});

describe('buildPlanData and schedule dates', () => {
  it('computes markup interest and first due date with no advance', () => {
    const plan = buildPlanData({
      customer: 'Ali',
      item: 'Phone',
      purchaseDate: '2026-03-05',
      price: 100000,
      advance: 0,
      interestRate: 0,
      months: 12
    });
    assert.equal(plan.financed, 100000);
    assert.equal(plan.perMonth, 8333.33);
    assert.equal(plan.schedule[0].date, '2026-03-10');
    assert.equal(plan.schedule.length, 12);
  });

  it('starts next month when purchase is after the 10th or an advance is paid', () => {
    const afterTenth = generateSchedule({
      purchaseDate: '2026-03-11',
      dueDay: 10,
      months: 2,
      perMonth: 1000,
      advance: 0
    });
    const withAdvance = generateSchedule({
      purchaseDate: '2026-03-05',
      dueDay: 10,
      months: 2,
      perMonth: 1000,
      advance: 500
    });
    assert.equal(afterTenth[0].date, '2026-04-10');
    assert.equal(withAdvance[0].date, '2026-04-10');
  });
});

describe('preservePaidInstallments', () => {
  it('keeps paid flags when the schedule is rebuilt', () => {
    const oldSchedule = [
      { installment: 1, paid: true, paidAt: '2026-04-10' },
      { installment: 2, paid: false }
    ];
    const newSchedule = [
      { installment: 1, paid: false },
      { installment: 2, paid: false },
      { installment: 3, paid: false }
    ];
    const result = preservePaidInstallments(oldSchedule, newSchedule);
    assert.equal(result.schedule[0].paid, true);
    assert.equal(result.schedule[0].paidAt, '2026-04-10');
    assert.equal(result.schedule[1].paid, false);
  });

  it('blocks shrinking below a paid installment number', () => {
    const result = preservePaidInstallments(
      [{ installment: 3, paid: true, paidAt: '2026-06-10' }],
      [{ installment: 1, paid: false }, { installment: 2, paid: false }]
    );
    assert.equal(result.error, 'Cannot reduce months below already paid installments');
  });
});

describe('summarizePlan', () => {
  const client = {
    months: 3,
    schedule: [
      { installment: 1, date: '2026-11-10', amount: 1000, paid: true, paidAt: '2026-11-12' },
      { installment: 2, date: '2026-12-10', amount: 1000, paid: true, paidAt: '2026-12-09' },
      { installment: 3, date: '2027-01-10', amount: 1000, paid: false }
    ]
  };

  it('reports current-month paid EMI and remaining balance', () => {
    const summary = summarizePlan(client, new Date(2026, 11, 27));
    assert.equal(summary.monthLabel, 'December 2026');
    assert.equal(summary.paidThisMonth.length, 1);
    assert.equal(summary.paidThisMonthAmount, 1000);
    assert.equal(summary.dueThisMonth[0].paid, true);
    assert.equal(summary.remainingCount, 1);
    assert.equal(summary.remainingAmount, 1000);
    assert.equal(summary.status, 'active');
    assert.equal(round2(summary.paidAmount), 2000);
  });

  it('marks overdue unpaid installments', () => {
    const overdueClient = {
      months: 1,
      schedule: [{ installment: 1, date: '2026-12-10', amount: 500, paid: false }]
    };
    const summary = summarizePlan(overdueClient, new Date(2026, 11, 27));
    assert.equal(summary.status, 'overdue');
    assert.equal(summary.overdue.length, 1);
  });
});

describe('invoiceFileName', () => {
  it('builds a safe download name', () => {
    const name = invoiceFileName(
      { customer: 'Waqar Ahmad' },
      { currentMonth: '2026-12' }
    );
    assert.equal(name, 'invoice-Waqar-Ahmad-2026-12.pdf');
  });
});

describe('buildInvoicePdf', () => {
  const client = {
    customer: 'Ali',
    item: 'Phone',
    price: 12000,
    advance: 0,
    interestRate: 0,
    interestAmount: 0,
    totalPayable: 12000,
    perMonth: 4000,
    months: 3,
    purchaseDate: '2026-10-01',
    dueDay: 10,
    schedule: [
      { installment: 1, date: '2026-10-10', amount: 4000, paid: true, paidAt: '2026-10-10' },
      { installment: 2, date: '2026-11-10', amount: 4000, paid: true, paidAt: '2026-11-11' },
      { installment: 3, date: '2026-12-10', amount: 4000, paid: false }
    ]
  };

  it('returns a PDF buffer for Noor Eini Corporation', async () => {
    const { buffer } = await buildInvoicePdf(client);
    assert.equal(COMPANY_NAME, 'Noor Eini Corporation');
    assert.equal(buffer.subarray(0, 4).toString(), '%PDF');
    assert.ok(buffer.length > 500);
  });

  it('still builds a multi-page schedule for a long plan', async () => {
    const longClient = {
      ...client,
      months: 24,
      schedule: Array.from({ length: 24 }, (_, index) => ({
        installment: index + 1,
        date: `2026-${String((index % 12) + 1).padStart(2, '0')}-10`,
        amount: 4000,
        paid: index < 4,
        paidAt: index < 4 ? '2026-10-10' : undefined
      }))
    };
    const { buffer } = await buildInvoicePdf(longClient);
    assert.equal(buffer.subarray(0, 4).toString(), '%PDF');
    assert.ok(buffer.length > 800);
  });
});
