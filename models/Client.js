const mongoose = require('mongoose');

const scheduleSchema = new mongoose.Schema({
  installment: { type: Number, required: true },
  date: { type: String, required: true },
  amount: { type: Number, required: true },
  paid: { type: Boolean, default: false },
  paidAt: { type: String }
}, { _id: false });

const clientSchema = new mongoose.Schema({
  customer: { type: String, required: true },
  item: { type: String, required: true },

  price: { type: Number, required: true },
  advance: { type: Number, default: 0 },
  interestRate: { type: Number, default: 0 },
  months: { type: Number, required: true },

  financed: { type: Number, required: true },
  interestAmount: { type: Number, required: true },
  totalPayable: { type: Number, required: true },
  perMonth: { type: Number, required: true },

  purchaseDate: { type: String, required: true },
  dueDay: { type: Number, default: 10 },

  schedule: [scheduleSchema]
}, { timestamps: true });

module.exports = mongoose.model('Client', clientSchema);
