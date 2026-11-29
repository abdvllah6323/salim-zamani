# Salim Zamani Furnitures website

Static Astro site on GitHub Pages, with Supabase for products, orders and admin login.

- `src/` – pages, components, styles and browser scripts
- `public/img/` – website photos (cropped and resized only; products never edited)
- `supabase/migrations/` – database setup; run in the Supabase SQL Editor
- `supabase/tests/` – attacker test suite, run automatically on every push

## Security rules for anyone working on this repo
- Only the **publishable** Supabase key may appear in code. Never commit the
  `service_role` / `sb_secret_` key, the database password or any API key.
- All data from the database is inserted with `textContent`, never `innerHTML`.
- No inline scripts or `style=""` attributes: the Content Security Policy blocks them.
- Every database change goes in a new migration plus new tests in `attack.py`.

## Local development
```
npm ci && npm run dev
```
