// @ts-check
import { defineConfig } from 'astro/config';

const SUPABASE = 'https://oneqzqweuiedmhunrfog.supabase.co';

// GitHub Pages serves the site under /salim-zamani until a custom domain is connected.
export default defineConfig({
  site: 'https://abdvllah6323.github.io',
  base: '/salim-zamani',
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
