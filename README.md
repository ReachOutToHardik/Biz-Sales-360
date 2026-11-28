# Biz Sales 360

Track clients, orders, invoices and payments (with % received / pending) for a mining business.
Built with Next.js + TypeScript.

## Start it
Double-click **Start Biz Sales 360.bat**, or run:

```
npm install
npm run dev
```

Then open http://localhost:3600

## Logins
One login page for everyone. The **owner** sees the full app; **project managers** get the `/pm` screen and
**team members** the `/team` daily work report screen. Give people logins in **Settings → Team**.
To move the data to Supabase and put the app online, follow **SETUP-ONLINE.md**.

## Where is my data?
- Until Supabase is set up, everything is saved in `data/db.json` in this folder (logins in `data/auth.json`).
- A copy of the previous day's data is kept in `data/auto-backups/`.
- Use **Settings & Backup → Download backup** regularly and keep it somewhere safe.

## Features
- Dashboard with a time filter (this month, quarter, financial year Apr–Mar, custom dates): billed vs received chart, collection %, receivables aging, top dues, overdue and upcoming payments
- Clients with outstanding / overdue status, sortable columns and a statement of account (invoices + ledger with opening/closing balance)
- Orders → invoices (GST, other charges, due date from credit days) → payments with % received
- PDF invoices and statements (jsPDF), CSV export, backup and restore
- MT = metric tonne (1,000 kg); change the unit in Settings

## Workflow
Settings (company details) → Clients → Orders → Invoices (against an order) → Payments.
The Dashboard shows total billed, received, pending, collection %, overdue invoices and client-wise outstanding.
