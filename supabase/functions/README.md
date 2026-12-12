# Edge Functions

`place-order/` is deployed automatically by `.github/workflows/functions.yml`
whenever anything in this folder changes (needs the `SUPABASE_ACCESS_TOKEN`
repository secret). Its own secrets live only in Supabase → Edge Functions → Secrets:
`TURNSTILE_SECRET_KEY`, `RESEND_API_KEY`, `OWNER_EMAIL`, `IP_SALT`.

The function has no website address written in it: an order is accepted only when the
request's origin is the same hostname Cloudflare Turnstile says the check was solved on.
Optional `SITE_ORIGINS` (comma-separated origins) locks it to exactly those.

The deploy token is scoped to Edge Functions only (no database access) and expires after 30 days.
