// @ts-check
import { defineConfig } from 'astro/config';

const SUPABASE = 'https://oneqzqweuiedmhunrfog.supabase.co';

// The site's address is never written in the code. It comes from where the site is built:
//   SITE_URL                       set by the GitHub deploy from the Pages settings (custom domain
//                                  included), or by hand on any other host
//   URL                            Netlify sets this automatically
//   VERCEL_PROJECT_PRODUCTION_URL  Vercel sets this automatically
// With none of them, the site is built for the root of whatever domain serves it.
/** @type {Record<string, string | undefined>} */
const env = /** @type {any} */ (globalThis).process.env;

function siteAddress() {
  const raw = env.SITE_URL
    || env.URL
    || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : '');
  if (!raw) return { site: undefined, base: '/' };
  const u = new URL(raw);
  if (u.protocol !== 'https:' && u.hostname !== 'localhost') u.protocol = 'https:';
  const base = ('/' + u.pathname.replace(/^\/+|\/+$/g, '') + '/').replace('//', '/');
  return { site: u.origin, base };
}
const { site, base } = siteAddress();

export default defineConfig({
  site,
  base,
  trailingSlash: 'always',
  output: 'static',
  build: { inlineStylesheets: 'never', assets: 'assets' },
  vite: { build: { assetsInlineLimit: 0 } },
  security: {
    // Astro writes a strict Content-Security-Policy <meta> into every page,
    // hashing its own scripts and styles. Nothing else may run.
    csp: {
      algorithm: 'SHA-384',
      directives: [
        "default-src 'none'",
        "base-uri 'none'",
        "object-src 'none'",
        "form-action 'self'",
        "manifest-src 'self'",
        `img-src 'self' data: blob: ${SUPABASE}`,
        "font-src https://fonts.gstatic.com",
        `connect-src 'self' ${SUPABASE} wss://oneqzqweuiedmhunrfog.supabase.co https://challenges.cloudflare.com`,
        "frame-src https://challenges.cloudflare.com",
        "upgrade-insecure-requests",
      ],
      styleDirective: { resources: ["'self'", 'https://fonts.googleapis.com'] },
      scriptDirective: { resources: ["'self'", 'https://challenges.cloudflare.com'] },
    },
  },
});
