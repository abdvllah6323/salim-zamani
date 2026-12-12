import type { APIRoute } from 'astro';

// Built for whatever address the site is published at, so a new domain needs no edit here.
export const GET: APIRoute = () => {
  const b = import.meta.env.BASE_URL;
  const body = ['User-agent: *', `Disallow: ${b}admin/`, `Disallow: ${b}track/`, `Disallow: ${b}checkout/`, `Disallow: ${b}qr/`, ''].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
