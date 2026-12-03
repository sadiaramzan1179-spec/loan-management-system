# Loan Records Demo (MVP)

A small web app that **keeps records** for one lender: borrowers, loans, EMI schedules and payments received.

**What it is NOT:** it does not issue loans, approve borrowers, move money, collect online payments, or make credit decisions.
**It is a demo with fictional data. Do not enter real customer information** (see "Before real data" below).

Tools: HTML/CSS/JavaScript (browser), Node.js + Express (server), SQLite (one local file).

## Windows setup (first time)
1. Install the **LTS** version of Node.js from https://nodejs.org (accept defaults). Restart your terminal afterwards.
2. Open the `loan-manager` folder. Click the folder's address bar, type `powershell`, press Enter.
3. Check Node works: `node -v` (should print v20 or higher).
4. Install packages: `npm install`
5. Create the fictional sample database: `npm run seed`
6. Start the app: `npm start`
7. Open http://localhost:3000 in your browser. Stop the server with `Ctrl + C`.

Optional: `npm test` checks the EMI maths.

**If `npm install` fails** on `better-sqlite3`: make sure you installed the LTS Node version (even-numbered, e.g. 20 or 22), delete the `node_modules` folder, and retry. If it still fails, copy the error text and search for "better-sqlite3 Windows install".

## Backup and reset
- **Backup:** in the app, Settings & data -> *Download database backup*. Or stop the server and copy `data\lender.db` somewhere safe.
- **Restore:** Settings & data -> *Restore a backup*. (The previous database is kept as `data\lender.db.bak`.)
- **Reset to fresh sample data:** stop the server, run `npm run seed`, start again. This **deletes** the current database.
- **Reset to empty:** stop the server, delete `data\lender.db`, start again (an empty database is created).

## How it works (files)
- `lib/emi.js` - EMI formula, schedule, month-end date handling (no database, easy to test)
- `lib/loans.js` - create loan, record payment, summary numbers
- `db.js` - SQLite tables; `server.js` - web routes; `seed.js` - sample data
- `public/` - the web page (`index.html`, `style.css`, `app.js`)

Design choices worth knowing: money is stored as whole **cents** (no decimal rounding bugs); every database query uses `?` placeholders (prevents SQL injection); inputs are validated on the server; the server listens on `127.0.0.1` so only your computer can reach it; CSV export neutralises cells starting with `= + - @`.
An installment counts as **paid only when its full scheduled amount is paid**. "Installments remaining" is a *count*; "Money remaining" is an *amount* and the app shows both separately. The last installment is adjusted so the balance ends at exactly 0.00.

## The EMI formula in plain language
A loan is repaid in equal monthly payments (EMI). Each month the borrower owes interest on whatever is still unpaid; the rest of the payment reduces the debt, so next month's interest is a little smaller.

- `r` = monthly rate = annual rate / 100 / 12 (12% a year -> 0.01)
- `n` = number of monthly payments
- `EMI = P * r * (1+r)^n / ((1+r)^n - 1)`  (if `r = 0`, simply `P / n`)

Each month: `interest = balance * r`, `principal part = EMI - interest`, `new balance = balance - principal part`.
Example: 10,000 at 12% for 12 months -> EMI = 888.49.

### C++ version (Programming Fundamentals)
```cpp
#include <iostream>
#include <cmath>
#include <iomanip>
using namespace std;

int main() {
    double P, annual;
    int n;
    cout << "Principal: ";             cin >> P;
    cout << "Annual rate (%): ";       cin >> annual;
    cout << "Months: ";                cin >> n;

    double r = annual / 100 / 12;
    double emi = (r == 0) ? P / n
                          : P * r * pow(1 + r, n) / (pow(1 + r, n) - 1);

    double balance = P;
    cout << fixed << setprecision(2);
    cout << "Month  Payment  Principal  Interest  Balance\n";
    for (int i = 1; i <= n; i++) {
        double interest  = balance * r;
        double principal = emi - interest;
        if (i == n) principal = balance;          // last month fixes rounding
        double payment = principal + interest;
        balance -= principal;
        cout << i << "  " << payment << "  " << principal << "  "
             << interest << "  " << balance << "\n";
    }
    return 0;
}
```

## Before real borrower data (security work needed)
This demo has **no login, no encryption and no audit trail**. Before real data you would need at least: user accounts with strong passwords and roles; HTTPS; encrypted database and encrypted, tested backups; an audit log of changes; protection against web attacks (CSRF, rate limiting, secure headers); safe hosting and updates; a data-retention and deletion policy; a privacy notice and consent; and compliance with the data-protection, lending and record-keeping laws where the lender operates (get qualified advice - rules differ by country). Interest-rate and fee rules for lenders are also regulated in many places; this app does not check them.

## Known limits of this first version
One lender, no logins, no loan CSV import (borrower import only), no editing/deleting records, no late fees, payments apply to one chosen installment at a time (no overpayment carry-over), dates use the computer's clock.
