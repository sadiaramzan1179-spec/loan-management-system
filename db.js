const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');
const DB_PATH = path.join(__dirname, 'data', 'lender.db');
const SCHEMA = `
CREATE TABLE IF NOT EXISTS borrowers(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT DEFAULT '', email TEXT DEFAULT '', note TEXT DEFAULT '',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS loans(
  id INTEGER PRIMARY KEY, borrower_id INTEGER NOT NULL REFERENCES borrowers(id),
  principal_cents INTEGER NOT NULL CHECK(principal_cents>0), annual_rate REAL NOT NULL CHECK(annual_rate>=0),
  term_months INTEGER NOT NULL CHECK(term_months>0), first_due TEXT NOT NULL, emi_cents INTEGER NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS installments(
  id INTEGER PRIMARY KEY, loan_id INTEGER NOT NULL REFERENCES loans(id), number INTEGER NOT NULL,
  due_date TEXT NOT NULL, amount_cents INTEGER NOT NULL, principal_cents INTEGER NOT NULL,
  interest_cents INTEGER NOT NULL, balance_cents INTEGER NOT NULL, paid_cents INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS payments(
  id INTEGER PRIMARY KEY, installment_id INTEGER NOT NULL REFERENCES installments(id),
  loan_id INTEGER NOT NULL REFERENCES loans(id), amount_cents INTEGER NOT NULL CHECK(amount_cents>0),
  paid_on TEXT NOT NULL, note TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT OR IGNORE INTO settings(key,value) VALUES
  ('lender_name','Demo Lender (fictional)'),('currency','$'),('date_format','YYYY-MM-DD');
`;
let db;
function open() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  db = new Database(DB_PATH);
  db.pragma('foreign_keys = ON');
  db.pragma('journal_mode = DELETE'); // keeps the whole database in ONE file (easy backup)
  db.exec(SCHEMA);
  return db;
}
const get = () => db;
module.exports = { open, get, DB_PATH };
