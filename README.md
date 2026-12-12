# Salim Zamani Furnitures website

Static Astro site with Supabase for products, orders and admin login. It runs on GitHub Pages
today, and the same code runs on any static host at any address.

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

## Moving to a new address (custom domain or another host)

The address is never written in the code. Every build asks the host where it lives, and the
order function trusts whichever domain Cloudflare confirms the robot check was solved on.

**Custom domain on GitHub Pages**
1. Point the domain at GitHub (DNS) and enter it in GitHub → Settings → Pages → Custom domain.
   Tick "Enforce HTTPS" once it is offered.
2. Cloudflare → Turnstile → this widget → Hostnames: add the domain (and `www.` if used).
3. Actions → "Test and deploy" → Run workflow. The site, links, sharing previews,
   robots.txt, order emails and security checks all switch to the new address.

The old `github.io` links keep working: GitHub forwards them to the custom domain.

**Another host** (Netlify, Vercel, Cloudflare Pages)
Connect the repository. Netlify and Vercel are configured by `netlify.toml` and `vercel.json`
and detect their own address. On Cloudflare Pages use build command `npm run build`, output
`dist`, and set the environment variable `SITE_URL` to the site's address. Then do step 2 above.

**Shop QR poster**
Open `/qr/` on the live site and tap "Print or save as PDF". The code is made from the
address the page is open on, so after any move, print it again from the new address.

Optional extra lock: the Supabase secret `SITE_ORIGINS` (e.g. `https://example.com,https://www.example.com`)
limits the order function to exactly those origins.
