const { buildSchedule } = require('./emi');
function httpErr(status, message) { const e = new Error(message); e.status = status; return e; }
function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function createLoan(db, { borrower_id, principal_cents, annual_rate, term_months, first_due }) {
  const { emi_cents, rows } = buildSchedule(principal_cents, annual_rate, term_months, first_due);
  return db.transaction(() => {
    const id = Number(db.prepare(
      'INSERT INTO loans(borrower_id,principal_cents,annual_rate,term_months,first_due,emi_cents) VALUES (?,?,?,?,?,?)'
    ).run(borrower_id, principal_cents, annual_rate, term_months, first_due, emi_cents).lastInsertRowid);
    const ins = db.prepare(`INSERT INTO installments(loan_id,number,due_date,amount_cents,principal_cents,interest_cents,balance_cents)
      VALUES (?,?,?,?,?,?,?)`);
    for (const r of rows) ins.run(id, r.number, r.due_date, r.amount_cents, r.principal_cents, r.interest_cents, r.balance_cents);
    return id;
  })();
}

// Records money the lender says it ALREADY received. Nothing is collected or transferred.
function recordPayment(db, { installment_id, amount_cents, paid_on, note }) {
  return db.transaction(() => {
    const i = db.prepare('SELECT * FROM installments WHERE id=?').get(installment_id);
    if (!i) throw httpErr(404, 'Installment not found');
    const left = i.amount_cents - i.paid_cents;
    if (!(amount_cents > 0)) throw httpErr(400, 'Amount must be greater than zero');
    if (amount_cents > left) throw httpErr(400, `Amount is more than the ${(left / 100).toFixed(2)} still due on this installment`);
    db.prepare('UPDATE installments SET paid_cents=paid_cents+? WHERE id=?').run(amount_cents, i.id);
    return Number(db.prepare('INSERT INTO payments(installment_id,loan_id,amount_cents,paid_on,note) VALUES (?,?,?,?,?)')
      .run(i.id, i.loan_id, amount_cents, paid_on, note || '').lastInsertRowid);
  })();
}

// An installment is "paid" ONLY when paid_cents >= amount_cents.
function summarize(db, loanId) {
  const rows = db.prepare('SELECT * FROM installments WHERE loan_id=? ORDER BY number').all(loanId);
  const today = todayISO();
  let paidCount = 0, paid = 0, remaining = 0, overdue = 0, overdueAmt = 0, next = null;
  for (const r of rows) {
    paid += r.paid_cents; remaining += r.amount_cents - r.paid_cents;
    if (r.paid_cents >= r.amount_cents) paidCount++;
    else {
      if (!next) next = r.due_date;
      if (r.due_date < today) { overdue++; overdueAmt += r.amount_cents - r.paid_cents; }
    }
  }
  return {
    total_installments: rows.length, paid_installments: paidCount,
    remaining_installments: rows.length - paidCount,   // a COUNT
    amount_paid_cents: paid, amount_remaining_cents: remaining, // MONEY
    next_due_date: next, overdue_installments: overdue, overdue_amount_cents: overdueAmt,
    status: paidCount === rows.length ? 'paid_off' : overdue > 0 ? 'overdue' : 'active'
  };
}
module.exports = { createLoan, recordPayment, summarize, httpErr, todayISO };
