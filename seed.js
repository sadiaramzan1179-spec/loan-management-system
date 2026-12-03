// Deletes the local database and creates FICTIONAL sample data. Run: npm run seed
const fs = require('fs');
const D = require('./db');
const { addMonths } = require('./lib/emi');
const { createLoan, recordPayment, todayISO } = require('./lib/loans');
for (const f of [D.DB_PATH, D.DB_PATH + '.bak']) fs.rmSync(f, { force: true });
const db = D.open();
const today = todayISO();
const people = [['Asha Verma', '555-0101', 'asha@example.com', 'Sample data'], ['Bruno Keller', '555-0102', 'bruno@example.com', 'Sample data'],
  ['Chen Lijun', '555-0103', '', 'Sample data'], ['Dara Okafor', '555-0104', 'dara@example.com', 'Sample data']];
const ids = people.map((p) => Number(db.prepare('INSERT INTO borrowers(name,phone,email,note) VALUES (?,?,?,?)').run(...p).lastInsertRowid));
const pay = (loanId, upto, partialLast) => {
  const rows = db.prepare('SELECT * FROM installments WHERE loan_id=? ORDER BY number').all(loanId);
  rows.slice(0, upto).forEach((r, k) => recordPayment(db, { installment_id: r.id,
    amount_cents: partialLast && k === upto - 1 ? Math.round(r.amount_cents / 2) : r.amount_cents, paid_on: r.due_date, note: 'Sample payment' }));
};
// Overdue: first due 4 months ago, 2 paid in full, 3rd only half paid
pay(createLoan(db, { borrower_id: ids[0], principal_cents: 500000, annual_rate: 12, term_months: 12, first_due: addMonths(today, -4) }), 3, true);
// Active: on schedule
pay(createLoan(db, { borrower_id: ids[1], principal_cents: 1200000, annual_rate: 9.5, term_months: 24, first_due: addMonths(today, -2) }), 2, false);
// Paid off
pay(createLoan(db, { borrower_id: ids[2], principal_cents: 150000, annual_rate: 0, term_months: 6, first_due: addMonths(today, -6) }), 6, false);
// Active, not started
createLoan(db, { borrower_id: ids[3], principal_cents: 800000, annual_rate: 15, term_months: 18, first_due: addMonths(today, 1) });
console.log('Sample database created with fictional data.');
