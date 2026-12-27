const toLocalISODate = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getSeedData = () => {
  const today = new Date();

  return [
    { name: 'Bilal Raof', item: 'Debt', totalEmi: 12, perMonth: 6500, paid: 10, remaining: 2, date: toLocalISODate(new Date(today.getFullYear(), today.getMonth() - 9, 1)) },
    { name: 'Mubeen', item: 'Mobile', totalEmi: 12, perMonth: 3600, paid: 8, remaining: 4, date: toLocalISODate(new Date(today.getFullYear(), today.getMonth() - 7, 1)) },
    { name: 'Abdullah Farooq', item: 'Mobile', totalEmi: 12, perMonth: 5000, paid: 4, remaining: 8, date: toLocalISODate(new Date(today.getFullYear(), today.getMonth() - 3, 1)) },
    { name: 'Hina', item: 'AC', totalEmi: 17, perMonth: 12500, paid: 5, remaining: 14, specialLast: 4500, date: toLocalISODate(new Date(today.getFullYear(), today.getMonth() - 4, 1)) },
    { name: 'Latif', item: 'Mobile', totalEmi: 12, perMonth: 4000, paid: 11, remaining: 1, date: toLocalISODate(new Date(today.getFullYear(), today.getMonth() - 10, 1)) },
    { name: 'Waqar', item: 'Mobile', totalEmi: 12, perMonth: 7600, paid: 4, remaining: 8, date: toLocalISODate(new Date(today.getFullYear(), today.getMonth() - 3, 1)) },
    { name: 'Hina', item: 'Mobile', totalEmi: 16, perMonth: 3500, paid: 4, remaining: 12, date: toLocalISODate(new Date(today.getFullYear(), today.getMonth() - 3, 1)) },
    { name: 'Shaheen', item: 'Mobile', totalEmi: 12, perMonth: 2000, paid: 2, remaining: 10, date: toLocalISODate(new Date(today.getFullYear(), today.getMonth() - 1, 1)) }
  ];
};

module.exports = { getSeedData };
