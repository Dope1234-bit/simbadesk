# SimbaDesk

Gym management for Zimbabwe, by Libz Enterprises. One app for the whole gym: members and plans, payments with numbered receipts, check-in at the desk or on a self check-in tablet, WhatsApp follow-ups that bring members back, a free-trial join page for every gym, reports, staff roles and an activity log.

Many gyms use one system. Each gym signs up on its own, gets 14 days free, then pays SimbaDesk by EcoCash. The SimbaDesk team approves payments and manages gyms from the platform console.

## Stack

- React 19, TypeScript, Vite, Tailwind CSS 4, installable as a phone app (PWA)
- Supabase: Postgres with Row Level Security, Auth, Edge Functions, pg_cron
- Hosted on Vercel

## How the data is protected

- Every table has Row Level Security. A signed-in person can only ever read rows of their own gym (`current_gym_id()` plus restrictive `tenant_isolation` policies).
- Browsers only read. Every change goes through a checked database function (`security definer`, owned by a role that still obeys row security), which checks the role and writes an audit entry.
- Trainers never see money: payments, expenses, reports and the activity log are owner and front-desk only.
- Payments are never deleted, only voided with a reason. Front desk can void only their own payment on the same day; owners can void any.
- The audit log can't be edited or deleted.
- A new login gets a starter password and no access at all until the person picks their own password.
- Billing: trial → payment due → read-only after 7 days' grace. Nothing is deleted; paying unlocks the gym at once. Plan limits (members, staff logins) are enforced in the database.

## Run it locally

```bash
npm install
cp .env.example .env   # fill in the Supabase URL and the anon (public) key
npm run dev
```

The service-role key is used only inside Edge Functions. It must never be put in a `VITE_` variable.

## Database and functions

- `supabase/migrations/` holds the full schema, functions, policies and the daily jobs, in order.
- `supabase/functions/`:
  - `signup-gym`: a new gym signs up (public, honeypot and rate limit)
  - `create-staff`: owner or front desk adds a login or issues a new starter password
  - `first-login-setup`: a person picks their own password the first time
  - `platform-setup`: one-time link for the SimbaDesk owner's platform account (public)
  - `platform-reset`: SimbaDesk support resets a gym owner's login

Deploy with the Supabase CLI: `supabase db push` and `supabase functions deploy <name>`. Set `APP_ORIGINS` (comma-separated) on the functions if the app is served from a domain other than `simbadesk*.vercel.app`.

## Deploy

Vercel builds with `npm run build` and serves `dist/`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the Vercel project. `vercel.json` sets a strict Content Security Policy and the single-page-app rewrites.

## Daily jobs (pg_cron)

- `simbadesk-billing-tick` 22:05 UTC: trial and payment-due checks, read-only lock after grace
- `simbadesk-cleanup` 03:17 UTC: clears old rate-limit entries
