# Putting Biz Sales 360 online (Supabase + hosting)

Until step 2 is done the app keeps working from the `data` folder on this computer, exactly as before.

## Who sees what

One login page for everyone. After logging in, each person lands on their own screen:

| Login | Screen | Can see |
|---|---|---|
| **Owner** (you) | Full office app | Everything: clients, orders, invoices, payments, costing, team, settings |
| **Project manager** | `/pm` | All orders, assigning people to orders, everyone's daily reports. No money, no salaries |
| **Team member** | `/team` | Only their assigned orders and their own daily work report |

You create the owner login the first time you open the app. You give the others a login in
**Settings → Team → Give login** (email, password, Team member or Project manager).

## 1. Create the tables in Supabase (once)

1. Open your project at <https://supabase.com/dashboard> and pick your project.
2. Left menu → **SQL Editor** → **New query**.
3. Open the file `supabase/setup.sql` from this folder, copy everything, paste it, and click **Run**.
4. New query again: do the same with `supabase/tables.sql`.

`setup.sql` creates the login and backup tables:

- `app_users`: everyone who can log in, with their role (`owner`, `manager`, `team`)
- `app_backups`: one full copy of the data per day
- `app_data`: the old single-document storage (only used until `tables.sql` is run; then kept as a backup)

`tables.sql` creates one table per kind of data, linked to each other:

- `clients`, `staff`, `orders` (+ `order_team` for who is on each project), `invoices`, `payments`, `work_logs` (daily reports), `expenses`, `settings`
- `app_meta`: a version number so two people saving at once can't overwrite each other
- `load_db()` / `save_changes()`: how the app reads everything and saves only what changed, all or nothing

The first time the app sees the new tables empty, it copies the data from `app_data` into them by itself.

All tables are locked: only this app's server can read them, never a browser.

## 2. Add the secret key on this computer

1. In Supabase: **Project Settings → API Keys → Secret keys** → copy the key (starts with `sb_secret_`).
2. Open the file `.env.local` in this folder with Notepad.
3. Paste the key after `SUPABASE_SECRET_KEY=`, then save the file.
4. Restart the app (close the black window, then double-click **Start Biz Sales 360.bat** again).

Never paste the secret key into chat, email or WhatsApp. Anyone with it can read and change all your data.

The first time the app connects, it copies everything from the `data` folder into Supabase by itself.
Then open the app: it asks you to create the **owner** login (because logins now live in Supabase).

## 3. Put it online so the team can use it anywhere (Vercel, free tier)

1. Create an account at <https://vercel.com> (sign in with GitHub is easiest).
2. Upload this project to a **private** GitHub repository (GitHub Desktop: *Add existing repository*).
   The `.gitignore` already keeps `.env.local`, `data/` and `node_modules/` out of it.
3. In Vercel: **Add New → Project** → pick the repository → before clicking Deploy, open
   **Environment Variables** and add the same four lines that are in `.env.local`:
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `SESSION_SECRET`.
4. Click **Deploy**. You get a link like `https://biz-sales-360.vercel.app`: send that to your team.

The online version must use Supabase (it has no `data` folder), so do steps 1 and 2 first.
