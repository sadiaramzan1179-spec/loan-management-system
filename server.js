const express = require('express');
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const D = require('./db');
const { createLoan, recordPayment, summarize, httpErr, todayISO } = require('./lib/loans');

D.open();
const db = () => D.get();
const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ---------- helpers ----------
const bad = (m) => { throw httpErr(400, m); };
const h = (fn) => (req, res) => {
  try { fn(req, res); }
  catch (e) {
    if (e.status) res.status(e.status).json({ error: e.message });
    else { console.error(e); res.status(500).json({ error: 'Server error' }); }
  }
};
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const toCents = (v) => Math.round(Number(v) * 100);
const like = (q) => '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stops spreadsheet formula injection
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
function loanList(q = '', status = '') {
  const rows = db().prepare(`SELECT l.*, b.name AS borrower_name FROM loans l JOIN borrowers b ON b.id=l.borrower_id
    WHERE (b.name LIKE ? ESCAPE '\\' OR b.phone LIKE ? ESCAPE '\\') ORDER BY l.id DESC`).all(like(q), like(q));
  const out = rows.map((l) => ({ ...l, ...summarize(db(), l.id) }));
  return status ? out.filter((l) => l.status === status) : out;
}

// ---------- settings ----------
const FORMATS = ['YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY'];
const getSettings = () => Object.fromEntries(db().prepare('SELECT key,value FROM settings').all().map((r) => [r.key, r.value]));
app.get('/api/settings', h((req, res) => res.json(getSettings())));
app.put('/api/settings', h((req, res) => {
  const b = req.body || {};
  const name = str(b.lender_name, 80), cur = str(b.currency, 6);
  if (!name) bad('Lender name is required');
  if (!cur) bad('Currency symbol is required');
  if (!FORMATS.includes(b.date_format)) bad('Unknown date format');
  const up = db().prepare('INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
  db().transaction(() => { up.run('lender_name', name); up.run('currency', cur); up.run('date_format', b.date_format); })();
  res.json(getSettings());
}));

// ---------- borrowers ----------
app.get('/api/borrowers', h((req, res) => {
  const q = str(req.query.q, 60);
  res.json(db().prepare(`SELECT b.*, (SELECT COUNT(*) FROM loans WHERE borrower_id=b.id) AS loan_count FROM borrowers b
    WHERE b.name LIKE ? ESCAPE '\\' OR b.phone LIKE ? ESCAPE '\\' ORDER BY b.name`).all(like(q), like(q)));
}));
function cleanBorrower(b) {
  const name = str(b.name, 100), email = str(b.email, 100);
  if (!name) bad('Borrower name is required');
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) bad('Email looks invalid');
  return [name, str(b.phone, 30), email, str(b.note, 300)];
}
app.post('/api/borrowers', h((req, res) => {
  const v = cleanBorrower(req.body || {});
  const id = db().prepare('INSERT INTO borrowers(name,phone,email,note) VALUES (?,?,?,?)').run(...v).lastInsertRowid;
  res.status(201).json({ id: Number(id) });
}));
app.post('/api/import/borrowers', h((req, res) => {
  const rows = parseCsv(String(req.body?.csv || '')).filter((r) => r.some((c) => c.trim()));
  if (rows.length < 2) bad('CSV needs a header row (name,phone,email,note) and at least one data row');
  if (rows.length > 1001) bad('Import at most 1000 rows at a time');
  const head = rows[0].map((c) => c.trim().toLowerCase());
  if (!head.includes('name')) bad('CSV header must include a "name" column');
  const col = (r, k) => (head.includes(k) ? r[head.indexOf(k)] : '');
  const ins = db().prepare('INSERT INTO borrowers(name,phone,email,note) VALUES (?,?,?,?)');
  const errors = []; let count = 0;
  db().transaction(() => {
    rows.slice(1).forEach((r, i) => {
      try { ins.run(...cleanBorrower({ name: col(r, 'name'), phone: col(r, 'phone'), email: col(r, 'email'), note: col(r, 'note') })); count++; }
      catch (e) { errors.push(`Row ${i + 2}: ${e.message}`); }
    });
  })();
  res.json({ imported: count, errors: errors.slice(0, 10) });
}));

// ---------- loans ----------
app.get('/api/loans', h((req, res) => {
  const st = ['active', 'overdue', 'paid_off'].includes(req.query.status) ? req.query.status : '';
  res.json(loanList(str(req.query.q, 60), st));
}));
app.post('/api/loans', h((req, res) => {
  const b = req.body || {};
  const borrower_id = Number(b.borrower_id), principal = Number(b.principal), rate = Number(b.annual_rate), term = Number(b.term_months);
  if (!db().prepare('SELECT 1 FROM borrowers WHERE id=?').get(borrower_id)) bad('Choose a borrower');
  if (!(principal > 0 && principal <= 1e9)) bad('Principal must be between 0 and 1,000,000,000');
  if (!(rate >= 0 && rate <= 100)) bad('Annual interest rate must be 0 to 100');
  if (!(Number.isInteger(term) && term >= 1 && term <= 600)) bad('Term must be a whole number of months, 1 to 600');
  if (!isDate(b.first_due)) bad('First due date is invalid');
  const id = createLoan(db(), { borrower_id, principal_cents: toCents(principal), annual_rate: rate, term_months: term, first_due: b.first_due });
  res.status(201).json({ id });
}));
app.get('/api/loans/:id', h((req, res) => {
  const loan = db().prepare(`SELECT l.*, b.name AS borrower_name, b.phone AS borrower_phone FROM loans l
    JOIN borrowers b ON b.id=l.borrower_id WHERE l.id=?`).get(Number(req.params.id));
  if (!loan) throw httpErr(404, 'Loan not found');
  res.json({
    loan, summary: summarize(db(), loan.id),
    installments: db().prepare('SELECT * FROM installments WHERE loan_id=? ORDER BY number').all(loan.id),
    payments: db().prepare(`SELECT p.*, i.number AS installment_number FROM payments p JOIN installments i ON i.id=p.installment_id
      WHERE p.loan_id=? ORDER BY p.id DESC`).all(loan.id)
  });
}));
app.post('/api/installments/:id/payments', h((req, res) => {
  const b = req.body || {};
  const amount = Number(b.amount);
  if (!Number.isFinite(amount)) bad('Enter a valid amount');
  if (!isDate(b.paid_on)) bad('Payment date is invalid');
  const id = recordPayment(db(), { installment_id: Number(req.params.id), amount_cents: toCents(amount), paid_on: b.paid_on, note: str(b.note, 200) });
  res.status(201).json({ id });
}));
app.get('/api/payments/:id', h((req, res) => {
  const p = db().prepare(`SELECT p.*, i.number AS installment_number, i.due_date, i.amount_cents AS installment_amount_cents,
      i.paid_cents AS installment_paid_cents, b.name AS borrower_name, l.id AS loan_id
    FROM payments p JOIN installments i ON i.id=p.installment_id JOIN loans l ON l.id=p.loan_id
    JOIN borrowers b ON b.id=l.borrower_id WHERE p.id=?`).get(Number(req.params.id));
  if (!p) throw httpErr(404, 'Payment not found');
  res.json({ payment: p, summary: summarize(db(), p.loan_id) });
}));

// ---------- dashboard ----------
app.get('/api/dashboard', h((req, res) => {
  const all = loanList();
  const count = (s) => all.filter((l) => l.status === s).length;
  res.json({
    active: count('active'), overdue: count('overdue'), paid_off: count('paid_off'),
    money_remaining_cents: all.reduce((a, l) => a + l.amount_remaining_cents, 0),
    overdue_amount_cents: all.reduce((a, l) => a + l.overdue_amount_cents, 0),
    overdue_loans: all.filter((l) => l.status === 'overdue').slice(0, 10)
  });
}));

// ---------- CSV export ----------
app.get('/api/export/loans.csv', h((req, res) => {
  const head = ['Loan ID', 'Borrower', 'Principal', 'Annual rate %', 'Term months', 'EMI', 'First due date', 'Status',
    'Paid installments', 'Total installments', 'Amount paid', 'Money remaining', 'Overdue installments'];
  const lines = [head.join(',')].concat(loanList().map((l) => [l.id, l.borrower_name, (l.principal_cents / 100).toFixed(2), l.annual_rate,
    l.term_months, (l.emi_cents / 100).toFixed(2), l.first_due, l.status, l.paid_installments, l.total_installments,
    (l.amount_paid_cents / 100).toFixed(2), (l.amount_remaining_cents / 100).toFixed(2), l.overdue_installments].map(csvCell).join(',')));
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="loans.csv"' }).send(lines.join('\r\n'));
}));

// ---------- backup / restore ----------
app.get('/api/backup', async (req, res) => {
  const tmp = path.join(path.dirname(D.DB_PATH), 'backup.tmp');
  try {
    await db().backup(tmp);
    res.download(tmp, `lender-backup-${todayISO()}.db`, () => fs.rm(tmp, () => {}));
  } catch (e) { console.error(e); res.status(500).json({ error: 'Backup failed' }); }
});
app.post('/api/restore', express.raw({ type: 'application/octet-stream', limit: '100mb' }), h((req, res) => {
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || buf.length < 100 || buf.subarray(0, 15).toString() !== 'SQLite format 3') bad('That is not a SQLite database file');
  const tmp = path.join(path.dirname(D.DB_PATH), 'restore.tmp');
  fs.writeFileSync(tmp, buf);
  try {
    const t = new Database(tmp, { readonly: true });
    const names = t.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
    t.close();
    for (const n of ['borrowers', 'loans', 'installments', 'payments']) if (!names.includes(n)) bad('Backup file is missing table: ' + n);
  } catch (e) { fs.rmSync(tmp, { force: true }); if (e.status) throw e; bad('Could not read that database file'); }
  db().close();
  fs.copyFileSync(D.DB_PATH, D.DB_PATH + '.bak'); // safety copy of what you had before
  fs.copyFileSync(tmp, D.DB_PATH);
  fs.rmSync(tmp, { force: true });
  D.open();
  res.json({ ok: true });
}));

const PORT = process.env.PORT || 3000;
app.listen(PORT, '127.0.0.1', () => console.log(`Loan Records DEMO running at http://localhost:${PORT} (this computer only)`));
