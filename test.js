const assert = require('assert');
const { buildSchedule, addMonths } = require('./lib/emi');
let s = buildSchedule(1000000, 12, 12, '2026-01-31');
assert.strictEqual(s.emi_cents, 88849);                 // 10,000 at 12% for 12 months = 888.49
assert.strictEqual(s.rows[11].balance_cents, 0);        // balance reaches zero
assert.strictEqual(s.rows.reduce((a, r) => a + r.principal_cents, 0), 1000000);
assert.strictEqual(s.rows[1].due_date, '2026-02-28');   // month-end handled
s = buildSchedule(100000, 0, 3, '2026-01-15');          // zero-interest case
assert.strictEqual(s.rows[2].balance_cents, 0);
assert.strictEqual(addMonths('2026-12-10', 2), '2027-02-10');
console.log('All tests passed');
