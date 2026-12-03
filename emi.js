// Pure maths, no database. Money is handled in CENTS (whole numbers) to avoid float drift.
function addMonths(iso, k) {
  const [y, m, d] = iso.split('-').map(Number);
  const t = m - 1 + k;
  const yy = y + Math.floor(t / 12);
  const mm = ((t % 12) + 12) % 12;
  const last = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate(); // last day of that month
  const dd = Math.min(d, last); // e.g. 31 Jan -> 28 Feb
  return `${yy}-${String(mm + 1).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

function calcEmi(P, annualRate, n) {
  const r = annualRate / 100 / 12;
  if (r === 0) return P / n;
  const f = Math.pow(1 + r, n);
  return (P * r * f) / (f - 1);
}

function buildSchedule(principalCents, annualRate, n, firstDue) {
  const r = annualRate / 100 / 12;
  const emi = Math.round(calcEmi(principalCents, annualRate, n));
  let bal = principalCents;
  const rows = [];
  for (let i = 1; i <= n; i++) {
    const interest = Math.round(bal * r);
    let principal, amount;
    if (i === n) { principal = bal; amount = principal + interest; } // last row absorbs rounding
    else { amount = emi; principal = emi - interest; }
    bal -= principal;
    rows.push({ number: i, due_date: addMonths(firstDue, i - 1), amount_cents: amount,
                principal_cents: principal, interest_cents: interest, balance_cents: bal });
  }
  return { emi_cents: emi, rows };
}
module.exports = { addMonths, calcEmi, buildSchedule };
