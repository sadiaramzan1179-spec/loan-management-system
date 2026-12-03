const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let S = {}, cur = ['dashboard'];
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const money = (c) => `${esc(S.currency)} ${(c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (iso) => { if (!iso) return '&mdash;'; const [y, m, d] = iso.split('-');
  return S.date_format === 'DD/MM/YYYY' ? `${d}/${m}/${y}` : S.date_format === 'MM/DD/YYYY' ? `${m}/${d}/${y}` : iso; };
const badge = (s) => `<span class="badge ${s}">${{ active: 'Active', overdue: 'Overdue', paid_off: 'Paid off' }[s]}</span>`;
const note = (t, bad) => { $('#msg').innerHTML = t ? `<div class="${bad ? 'err' : 'ok'}">${esc(t)}</div>` : ''; };
async function api(url, opt = {}) {
  const r = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...opt });
  let d = null; try { d = await r.json(); } catch {}
  if (!r.ok) throw new Error(d?.error || 'Request failed');
  return d;
}
const dlg = (html) => { $('#dlg').innerHTML = html + '<p class="noprint"><button data-act="close">Close</button></p>'; if (!$('#dlg').open) $('#dlg').showModal(); };
const stat = (v, l) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`;

const views = {
  async dashboard() {
    const d = await api('/api/dashboard');
    $('#view').innerHTML = `<div class="grid">${stat(d.active, 'Active loans')}${stat(d.overdue, 'Overdue loans')}${stat(d.paid_off, 'Paid-off loans')}
      ${stat(money(d.money_remaining_cents), 'Money still to be paid')}${stat(money(d.overdue_amount_cents), 'Overdue money')}</div>
      <h3>Overdue loans</h3><div class="wrap"><table><tr><th>Borrower</th><th>Overdue installments</th><th>Overdue money</th></tr>
      ${d.overdue_loans.map((l) => `<tr data-act="open" data-id="${l.id}"><td>${esc(l.borrower_name)}</td><td>${l.overdue_installments}</td><td>${money(l.overdue_amount_cents)}</td></tr>`).join('') || '<tr><td colspan=3>None.</td></tr>'}</table></div>`;
  },
  async borrowers() {
    $('#view').innerHTML = `<div class="card"><b>Add borrower</b><form data-form="borrower"><div class="row">
      <div><label>Name *</label><input name="name" required maxlength="100"></div><div><label>Phone</label><input name="phone" maxlength="30"></div>
      <div><label>Email</label><input name="email" type="email" maxlength="100"></div><div><label>Note</label><input name="note" maxlength="300"></div></div>
      <button class="primary">Add borrower</button></form></div>
      <div class="row"><input id="q" data-live="borrowers" placeholder="Search name or phone"></div>
      <div class="wrap"><table><tr><th>Name</th><th>Phone</th><th>Email</th><th>Loans</th></tr><tbody id="tbl"></tbody></table></div>`;
    loadBorrowers();
  },
  async loans() {
    $('#view').innerHTML = `<div class="row"><input id="q" data-live="loans" placeholder="Search borrower name or phone">
      <select id="st" data-live="loans"><option value="">All statuses</option><option value="active">Active</option><option value="overdue">Overdue</option><option value="paid_off">Paid off</option></select></div>
      <div class="wrap"><table><tr><th>Borrower</th><th>Principal</th><th>EMI</th><th>Installments paid</th><th>Money remaining</th><th>Next due</th><th>Status</th></tr><tbody id="tbl"></tbody></table></div>`;
    loadLoans();
  },
  async newLoan(borrowerId) {
    const B = await api('/api/borrowers');
    $('#view').innerHTML = B.length ? `<div class="card"><b>New loan record</b><p class="muted">Records a loan the lender has already agreed to. This app does not approve or pay out loans.</p>
      <form data-form="loan"><div class="row"><div><label>Borrower</label><select name="borrower_id">${B.map((b) => `<option value="${b.id}" ${b.id == borrowerId ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></div>
      <div><label>Principal</label><input name="principal" type="number" step="0.01" min="0.01" required></div>
      <div><label>Annual interest rate (%)</label><input name="annual_rate" type="number" step="0.01" min="0" max="100" value="12" required></div>
      <div><label>Term (months)</label><input name="term_months" type="number" step="1" min="1" max="600" required></div>
      <div><label>First due date</label><input name="first_due" type="date" value="${today()}" required></div></div>
      <button class="primary">Create loan &amp; schedule</button></form></div>` : '<p>Add a borrower first.</p>';
  },
  async loan(id) {
    const d = await api('/api/loans/' + id), L = d.loan, s = d.summary, t = today();
    $('#view').innerHTML = `<h2>${esc(L.borrower_name)} ${badge(s.status)}</h2>
      <p class="muted">Principal ${money(L.principal_cents)} &middot; ${L.annual_rate}% a year &middot; ${L.term_months} months &middot; EMI ${money(L.emi_cents)}</p>
      <div class="grid">${stat(s.total_installments, 'Total installments')}${stat(s.paid_installments, 'Fully paid installments')}${stat(s.remaining_installments, 'Installments remaining (count)')}
      ${stat(money(s.amount_paid_cents), 'Amount paid')}${stat(money(s.amount_remaining_cents), 'Money remaining')}${stat(date(s.next_due_date), 'Next due date')}
      ${stat(s.overdue_installments + ' (' + money(s.overdue_amount_cents) + ')', 'Overdue installments')}</div>
      <p><button data-act="reminder" data-id="${L.id}">Prepare reminder message</button></p>
      <h3>Schedule</h3><div class="wrap"><table><tr><th>#</th><th>Due</th><th>EMI</th><th>Principal</th><th>Interest</th><th>Balance after</th><th>Paid</th><th></th></tr>
      ${d.installments.map((i) => { const full = i.paid_cents >= i.amount_cents;
        return `<tr><td>${i.number}</td><td>${date(i.due_date)}${!full && i.due_date < t ? ' <span class="badge overdue">late</span>' : ''}</td><td>${money(i.amount_cents)}</td><td>${money(i.principal_cents)}</td><td>${money(i.interest_cents)}</td><td>${money(i.balance_cents)}</td>
        <td>${full ? 'Paid' : money(i.paid_cents)}</td><td>${full ? '' : `<button data-act="pay" data-id="${i.id}" data-n="${i.number}" data-left="${i.amount_cents - i.paid_cents}" data-loan="${L.id}">Record payment</button>`}</td></tr>`; }).join('')}</table></div>
      <h3>Payments</h3><div class="wrap"><table><tr><th>Date</th><th>Installment</th><th>Amount</th><th>Note</th><th></th></tr>
      ${d.payments.map((p) => `<tr><td>${date(p.paid_on)}</td><td>#${p.installment_number}</td><td>${money(p.amount_cents)}</td><td>${esc(p.note)}</td><td><button data-act="receipt" data-id="${p.id}">Receipt</button></td></tr>`).join('') || '<tr><td colspan=5>No payments recorded.</td></tr>'}</table></div>`;
    window.__loan = d;
  },
  async settings() {
    $('#view').innerHTML = `<div class="card"><b>Settings</b><form data-form="settings"><div class="row">
      <div><label>Lender name</label><input name="lender_name" value="${esc(S.lender_name)}" maxlength="80"></div>
      <div><label>Currency symbol</label><input name="currency" value="${esc(S.currency)}" maxlength="6"></div>
      <div><label>Date format</label><select name="date_format">${['YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY'].map((f) => `<option ${f === S.date_format ? 'selected' : ''}>${f}</option>`).join('')}</select></div></div>
      <button class="primary">Save settings</button></form></div>
    <div class="card"><b>Data</b><p><a href="/api/export/loans.csv">Export loans (CSV)</a> &middot; <a href="/api/backup">Download database backup</a></p>
      <label>Import borrowers from CSV (columns: name, phone, email, note)</label><input type="file" accept=".csv" data-file="import">
      <label>Restore a backup (.db) &mdash; replaces ALL current data (a .bak copy is kept)</label><input type="file" accept=".db" data-file="restore"></div>`;
  }
};
async function loadBorrowers() {
  const B = await api('/api/borrowers?q=' + encodeURIComponent($('#q').value));
  $('#tbl').innerHTML = B.map((b) => `<tr><td>${esc(b.name)}</td><td>${esc(b.phone)}</td><td>${esc(b.email)}</td><td>${b.loan_count} <button data-act="newLoanFor" data-id="${b.id}">+ Loan</button></td></tr>`).join('') || '<tr><td colspan=4>No borrowers found.</td></tr>';
}
async function loadLoans() {
  const L = await api(`/api/loans?q=${encodeURIComponent($('#q').value)}&status=${$('#st').value}`);
  $('#tbl').innerHTML = L.map((l) => `<tr data-act="open" data-id="${l.id}"><td>${esc(l.borrower_name)}</td><td>${money(l.principal_cents)}</td><td>${money(l.emi_cents)}</td><td>${l.paid_installments} of ${l.total_installments}</td><td>${money(l.amount_remaining_cents)}</td><td>${date(l.next_due_date)}</td><td>${badge(l.status)}</td></tr>`).join('') || '<tr><td colspan=7>No loans found.</td></tr>';
}
async function go(v, arg) {
  cur = [v, arg]; note('');
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.v === v || (v === 'loan' && b.dataset.v === 'loans')));
  try { await views[v](arg); } catch (e) { note(e.message, 1); }
}
async function loadSettings() { S = await api('/api/settings'); $('#brand').textContent = S.lender_name; }

const actions = {
  nav: (d) => go(d.v), open: (d) => go('loan', d.id), newLoanFor: (d) => go('newLoan', d.id), close: () => $('#dlg').close(), print: () => window.print(),
  pay: (d) => dlg(`<h3>Record payment &mdash; installment #${d.n}</h3><p class="muted">Records money already received. Still due on this installment: ${money(+d.left)}</p>
    <form data-form="pay" data-id="${d.id}" data-loan="${d.loan}"><label>Amount</label><input name="amount" type="number" step="0.01" min="0.01" max="${d.left / 100}" value="${d.left / 100}" required>
    <label>Date received</label><input name="paid_on" type="date" value="${today()}" required><label>Note</label><input name="note" maxlength="200">
    <p><button class="primary">Save payment</button></p></form>`),
  async receipt(d) {
    const { payment: p, summary: s } = await api('/api/payments/' + d.id);
    dlg(`<h2>Payment receipt</h2><p><b>${esc(S.lender_name)}</b><br>Receipt #${p.id} &middot; ${date(p.paid_on)}</p>
      <p>Received from: <b>${esc(p.borrower_name)}</b><br>Loan #${p.loan_id}, installment #${p.installment_number} (due ${date(p.due_date)})</p>
      <p>Amount received: <b>${money(p.amount_cents)}</b><br>Paid so far on this installment: ${money(p.installment_paid_cents)} of ${money(p.installment_amount_cents)}<br>
      Money remaining on loan: ${money(s.amount_remaining_cents)}<br>Installments remaining: ${s.remaining_installments}</p>
      <p class="muted">Sample receipt &mdash; fictional demo data.</p><p class="noprint"><button class="primary" data-act="print">Print</button></p>`);
  },
  reminder(d) {
    const x = window.__loan, i = x.installments.find((r) => r.paid_cents < r.amount_cents);
    if (!i) return note('This loan is fully paid; no reminder needed.');
    const msg = `Hello ${x.loan.borrower_name}, this is a friendly reminder from ${S.lender_name}. Installment #${i.number} of ${money(i.amount_cents - i.paid_cents).replace(/&amp;/g, '&')} ` +
      `is due on ${date(i.due_date)}. Please contact us if you have any questions. Thank you.`;
    dlg(`<h3>Reminder message</h3><p class="muted">Copy and send it yourself. The app never sends messages.</p><textarea id="rem">${esc(msg)}</textarea>
      <p><button class="primary" data-act="copy">Copy</button></p>`);
  },
  async copy() { const t = $('#rem'); t.select(); try { await navigator.clipboard.writeText(t.value); } catch { document.execCommand('copy'); } }
};
const forms = {
  async borrower(f) { await api('/api/borrowers', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(f))) }); f.reset(); note('Borrower added'); loadBorrowers(); },
  async loan(f) { const r = await api('/api/loans', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(f))) }); go('loan', r.id); },
  async settings(f) { S = await api('/api/settings', { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(f))) }); $('#brand').textContent = S.lender_name; note('Settings saved'); },
  async pay(f) { const r = await api(`/api/installments/${f.dataset.id}/payments`, { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(f))) });
    $('#dlg').close(); await go('loan', f.dataset.loan); actions.receipt({ id: r.id }); }
};
document.addEventListener('click', (e) => { const t = e.target.closest('[data-act]'); if (t) actions[t.dataset.act](t.dataset, t); });
document.addEventListener('input', (e) => { if (e.target.dataset.live === 'borrowers') loadBorrowers(); if (e.target.dataset.live === 'loans') loadLoans(); });
document.addEventListener('submit', async (e) => { e.preventDefault(); try { await forms[e.target.dataset.form](e.target); } catch (err) { note(err.message, 1); } });
document.addEventListener('change', async (e) => {
  const k = e.target.dataset.file, f = e.target.files?.[0]; if (!k || !f) return;
  try {
    if (k === 'import') { const r = await api('/api/import/borrowers', { method: 'POST', body: JSON.stringify({ csv: await f.text() }) });
      note(`Imported ${r.imported} borrowers.` + (r.errors.length ? ' Problems: ' + r.errors.join('; ') : ''), r.errors.length > 0); }
    if (k === 'restore' && confirm('Replace ALL current data with this backup?')) {
      await api('/api/restore', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: await f.arrayBuffer() });
      await loadSettings(); note('Backup restored.'); }
  } catch (err) { note(err.message, 1); }
  e.target.value = '';
});
loadSettings().then(() => go('dashboard'));
