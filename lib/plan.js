function parseLocalDate(dateStr) {
  const [year, month, day] = String(dateStr).split('-').map(Number);
  return new Date(year, month - 1, day);
}

function toLocalISODate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function round2(n) {
  return Number(Number(n).toFixed(2));
}

function computeFirstDueDate(purchaseDateStr, dueDay, hasAdvance) {
  const purchaseDate = parseLocalDate(purchaseDateStr);
  const year = purchaseDate.getFullYear();
  const monthIndex = purchaseDate.getMonth();

  if (hasAdvance) {
    return new Date(year, monthIndex + 1, dueDay);
  }

  if (purchaseDate.getDate() <= dueDay) {
    return new Date(year, monthIndex, dueDay);
  }

  return new Date(year, monthIndex + 1, dueDay);
}

function generateSchedule({ purchaseDate, dueDay, months, perMonth, advance }) {
  const firstDue = computeFirstDueDate(purchaseDate, dueDay, advance > 0);
  const schedule = [];

  for (let i = 0; i < months; i++) {
    const due = new Date(firstDue.getFullYear(), firstDue.getMonth() + i, dueDay);
    schedule.push({
      installment: i + 1,
      date: toLocalISODate(due),
      amount: round2(perMonth),
      paid: false,
      paidAt: undefined
    });
  }

  return schedule;
}

function validatePlanInput(body) {
  const customer = String(body.customer ?? '').trim();
  const item = String(body.item ?? '').trim();
  const purchaseDate = String(body.purchaseDate ?? '').trim();

  if (!customer || !item || !purchaseDate) {
    return { error: 'Missing required fields' };
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)) {
    return { error: 'Invalid purchase date' };
  }

  const price = Number(body.price);
  const advance = Number(body.advance ?? 0);
  const interestRate = Number(body.interestRate ?? 0);
  const months = Number(body.months);

  if (!Number.isFinite(price) || price <= 0) return { error: 'Invalid price' };
  if (!Number.isFinite(advance) || advance < 0) return { error: 'Invalid advance' };
  if (advance > price) return { error: 'Advance cannot be greater than price' };
  if (!Number.isFinite(interestRate) || interestRate < 0) return { error: 'Invalid interest rate' };
  if (!Number.isInteger(months) || months <= 0) return { error: 'Invalid months' };

  return {
    values: { customer, item, purchaseDate, price, advance, interestRate, months }
  };
}

function buildPlanData(values, dueDay = 10) {
  const financed = round2(values.price - values.advance);
  const interestAmount = round2(financed * (values.interestRate / 100));
  const totalPayable = round2(financed + interestAmount);
  const perMonth = round2(totalPayable / values.months);
  const purchaseDate = toLocalISODate(parseLocalDate(values.purchaseDate));

  return {
    customer: values.customer,
    item: values.item,
    price: round2(values.price),
    advance: round2(values.advance),
    interestRate: round2(values.interestRate),
    months: values.months,
    financed,
    interestAmount,
    totalPayable,
    perMonth,
    purchaseDate,
    dueDay,
    schedule: generateSchedule({
      purchaseDate,
      dueDay,
      months: values.months,
      perMonth,
      advance: values.advance
    })
  };
}

function financialFieldsChanged(client, values) {
  return (
    round2(client.price) !== round2(values.price) ||
    round2(client.advance) !== round2(values.advance) ||
    round2(client.interestRate) !== round2(values.interestRate) ||
    Number(client.months) !== Number(values.months) ||
    client.purchaseDate !== toLocalISODate(parseLocalDate(values.purchaseDate))
  );
}

function preservePaidInstallments(oldSchedule, newSchedule) {
  const paidByNumber = new Map();
  for (const entry of oldSchedule) {
    if (entry.paid) {
      paidByNumber.set(entry.installment, entry.paidAt);
    }
  }

  const droppedPaid = [...paidByNumber.keys()].some(
    (installment) => installment > newSchedule.length
  );
  if (droppedPaid) {
    return { error: 'Cannot reduce months below already paid installments' };
  }

  for (const entry of newSchedule) {
    if (paidByNumber.has(entry.installment)) {
      entry.paid = true;
      entry.paidAt = paidByNumber.get(entry.installment);
    }
  }

  return { schedule: newSchedule };
}

function monthKey(dateStr) {
  return String(dateStr).slice(0, 7);
}

function summarizePlan(client, today = new Date()) {
  const todayIso = toLocalISODate(today);
  const currentMonth = monthKey(todayIso);
  const schedule = client.schedule || [];

  const paidEntries = schedule.filter((entry) => entry.paid);
  const unpaidEntries = schedule.filter((entry) => !entry.paid);
  const dueThisMonth = schedule.filter((entry) => monthKey(entry.date) === currentMonth);
  const paidThisMonth = paidEntries.filter(
    (entry) => entry.paidAt && monthKey(entry.paidAt) === currentMonth
  );
  const overdue = unpaidEntries.filter((entry) => entry.date < todayIso);
  const nextDue = unpaidEntries[0] || null;

  const paidAmount = round2(paidEntries.reduce((sum, entry) => sum + entry.amount, 0));
  const remainingAmount = round2(unpaidEntries.reduce((sum, entry) => sum + entry.amount, 0));
  const paidThisMonthAmount = round2(
    paidThisMonth.reduce((sum, entry) => sum + entry.amount, 0)
  );

  let status = 'active';
  if (unpaidEntries.length === 0) status = 'completed';
  else if (overdue.length > 0) status = 'overdue';
  else if (dueThisMonth.some((entry) => !entry.paid)) status = 'due';

  return {
    todayIso,
    currentMonth,
    monthLabel: today.toLocaleString('en-GB', { month: 'long', year: 'numeric' }),
    paidCount: paidEntries.length,
    remainingCount: unpaidEntries.length,
    paidAmount,
    remainingAmount,
    dueThisMonth,
    paidThisMonth,
    paidThisMonthAmount,
    overdue,
    nextDue,
    status
  };
}

module.exports = {
  parseLocalDate,
  toLocalISODate,
  round2,
  computeFirstDueDate,
  generateSchedule,
  validatePlanInput,
  buildPlanData,
  financialFieldsChanged,
  preservePaidInstallments,
  summarizePlan
};
