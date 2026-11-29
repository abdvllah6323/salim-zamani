# Edge Functions

`place-order/` is deployed automatically by `.github/workflows/functions.yml`
whenever anything in this folder changes (needs the `SUPABASE_ACCESS_TOKEN`
repository secret). Its own secrets live only in Supabase → Edge Functions → Secrets:
`TURNSTILE_SECRET_KEY`, `RESEND_API_KEY`, `OWNER_EMAIL`, `IP_SALT`.

The deploy token is scoped to Edge Functions only (no database access) and expires after 30 days.
