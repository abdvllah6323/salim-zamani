// Supabase Edge Function: place-order
// The only door through which a website order can be created.
//
//  1. Accepts POST only from a page whose address matches the hostname Cloudflare
//     confirms the robot check was solved on. The site's address is not written
//     here: the hostnames allowed in Cloudflare Turnstile decide it, so moving to
//     a new domain only means adding that domain in Cloudflare.
//  2. Rejects oversized or malformed bodies and filled-in honeypot fields.
//  3. Verifies the Cloudflare Turnstile "not a robot" token with Cloudflare.
//  4. Calls the database function place_order() with the service key, passing
//     a salted hash of the visitor's IP for rate limiting. Product names are
//     taken from the database, never from the request.
//  5. Emails the owner (every customer value is HTML-escaped).
//
// Secrets (Supabase Dashboard → Edge Functions → Secrets), never in this repo:
//   TURNSTILE_SECRET_KEY, RESEND_API_KEY, OWNER_EMAIL, IP_SALT
// Optional extra lock: SITE_ORIGINS=https://a.com,https://www.a.com (only these origins).
// Optional, only once the owner has a verified domain in Resend:
//   CUSTOMER_EMAILS=on, FROM_EMAIL (e.g. orders@hisdomain.com)
// Provided automatically by Supabase: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';

const MAX_BODY = 8 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHONE = /^\+?[0-9][0-9 ()-]{6,19}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const env = (k: string) => Deno.env.get(k) ?? '';
const BASE_PATH = /^\/(?:(?!\.{1,2}\/)[A-Za-z0-9._~-]{1,40}\/){0,3}$/;

/** A well-formed https origin (no path, user or port tricks), and on SITE_ORIGINS when that is set. */
function originOk(origin: string | null): origin is string {
  if (!origin || origin.length > 200) return false;
  let u: URL;
  try { u = new URL(origin); } catch { return false; }
  if (u.protocol !== 'https:' || u.port || u.username || u.password || u.origin !== origin) return false;
  const lock = env('SITE_ORIGINS').split(',').map((x) => x.trim()).filter(Boolean);
  return !lock.length || lock.includes(origin);
}

function headers(origin: string | null) {
  const h = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Origin',
  });
  if (originOk(origin)) {
    h.set('Access-Control-Allow-Origin', origin);
    h.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    h.set('Access-Control-Allow-Headers', 'authorization, apikey, content-type, x-client-info');
    h.set('Access-Control-Max-Age', '600');
  }
  return h;
}
const reply = (origin: string | null, status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: headers(origin) });
const fail = (origin: string | null, status: number, error: string) => reply(origin, status, { ok: false, error });

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max + 1) : '');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

interface Customer { name: string; phone: string; email: string; address: string; city: string; note: string }

function validate(body: any): { customer: Customer; items: { product_id: string; quantity: number }[]; token: string } | string {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'Invalid request.';
  if (str(body.website, 200) !== '') return 'Invalid request.'; // honeypot: humans never see this field
  const c = body.customer ?? {};
  const customer: Customer = {
    name: str(c.name, 80), phone: str(c.phone, 20), email: str(c.email, 254),
    address: str(c.address, 300), city: str(c.city, 80), note: str(c.note, 1000),
  };
  if (customer.name.length < 2 || customer.name.length > 80) return 'Please enter your full name.';
  if (!PHONE.test(customer.phone)) return 'Please enter a valid phone number.';
  if (customer.email && (customer.email.length > 254 || !EMAIL.test(customer.email))) return 'Please enter a valid email address or leave it empty.';
  if (customer.address.length < 5 || customer.address.length > 300) return 'Please enter your delivery address.';
  if (customer.city.length < 2 || customer.city.length > 80) return 'Please enter your city or area.';
  if (customer.note.length > 1000) return 'Your note is too long.';
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 20) return 'Your cart is empty or too large.';
  const items = [];
  for (const it of body.items) {
    const q = Number(it?.quantity);
    if (!UUID.test(String(it?.product_id ?? '')) || !Number.isInteger(q) || q < 1 || q > 20) return 'Your cart has an invalid item.';
    items.push({ product_id: String(it.product_id).toLowerCase(), quantity: q });
  }
  const token = str(body.turnstileToken, 2048);
  if (!token) return 'Please complete the security check.';
  return { customer, items, token };
}

/** Returns '' when the token is valid, otherwise a short reason code (safe to show; no secrets). */
async function verifyTurnstile(token: string, host: string): Promise<string> {
  const secret = env('TURNSTILE_SECRET_KEY').trim();
  if (!secret) return 'no-secret';
  const form = new FormData();
  form.append('secret', secret);
  form.append('response', token);
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', body: form, signal: AbortSignal.timeout(8000),
    });
    const d = await r.json();
    if (d?.success !== true) return (Array.isArray(d?.['error-codes']) && d['error-codes'].join(',')) || 'rejected';
    if (d?.hostname !== host) return 'hostname-mismatch'; // solved on a different site than the one asking
    if (d?.action && d.action !== 'order') return 'action-mismatch';
    return '';
  } catch {
    return 'verify-unreachable';
  }
}

async function sha256Hex(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function emailOwner(ref: string, items: any[], c: Customer, site: string) {
  const key = env('RESEND_API_KEY'), to = env('OWNER_EMAIL');
  if (!key || !to) return;
  const rows = items.map((i) =>
    `<tr><td style="padding:10px 0;border-bottom:1px solid #eee3d6;font-weight:bold;word-break:break-word">${esc(String(i.quantity))} × ${esc(String(i.name))}</td></tr>`).join('');
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;color:#1f1814;font-size:16px;line-height:1.5">
<h2 style="margin:0 0 4px;font-size:20px;word-break:break-word">New order request ${esc(ref)}</h2>
<p style="margin:0 0 16px;color:#6d6056">Call or WhatsApp the customer to agree the details, payment and delivery, then approve or reject it in the dashboard.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;border-collapse:collapse;border-top:1px solid #e2d4c3">${rows}</table>
<h3 style="margin:20px 0 6px;font-size:16px">Customer</h3>
<p style="margin:0;word-break:break-word">${esc(c.name)}<br><a href="tel:${esc(c.phone.replace(/[^0-9+]/g, ''))}" style="color:#8e6234">${esc(c.phone)}</a>${c.email ? '<br>' + esc(c.email) : ''}<br>${esc(c.address)}, ${esc(c.city)}</p>
${c.note ? `<h3 style="margin:20px 0 6px;font-size:16px">Note</h3><p style="margin:0;white-space:pre-line;word-break:break-word">${esc(c.note)}</p>` : ''}
<p style="margin:24px 0 0"><a href="${esc(site + 'admin/')}" style="display:inline-block;background:#1c1612;color:#f7f1e9;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:bold">Open the dashboard</a></p></div>`;
  const text = `New order request ${ref}\n\n${items.map((i) => `${i.quantity} x ${i.name}`).join('\n')}\n\n${c.name}\n${c.phone}\n${c.email}\n${c.address}, ${c.city}\n${c.note ? '\nNote: ' + c.note : ''}\n\nContact the customer, then approve or reject in the dashboard.`;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: 'Salim Zamani Website <onboarding@resend.dev>',
        to: [to],
        subject: `New order request ${ref}`,
        html, text,
        ...(c.email ? { reply_to: c.email } : {}),
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) console.error('resend failed', r.status);
  } catch (e) {
    console.error('resend error', String(e));
  }
}

/** Customer confirmation email. Off unless CUSTOMER_EMAILS=on and FROM_EMAIL is a verified-domain address. */
async function emailCustomer(ref: string, items: any[], c: Customer, token: string, site: string) {
  const key = env('RESEND_API_KEY'), from = env('FROM_EMAIL');
  if (env('CUSTOMER_EMAILS') !== 'on' || !key || !from || !c.email) return;
  const link = `${site}track/?t=${token}`;
  const rows = items.map((i) => `<li>${esc(String(i.quantity))} × ${esc(String(i.name))}</li>`).join('');
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;color:#1f1814">
<h2 style="margin:0 0 6px">Thank you, ${esc(c.name.split(' ')[0])}!</h2>
<p style="margin:0 0 14px">We have received your order <b>${esc(ref)}</b>. We will contact you on ${esc(c.phone)} to confirm your order and delivery. No payment has been taken.</p>
<ul style="padding-left:18px;line-height:1.7">${rows}</ul>
<p style="margin:22px 0"><a href="${esc(link)}" style="background:#1c1612;color:#f7f1e9;padding:12px 20px;border-radius:999px;text-decoration:none">Track your order</a></p>
<p style="color:#6d6056;font-size:13px">Salim Zamani Furnitures · Kaduna, Nigeria</p></div>`;
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: `Salim Zamani Furnitures <${from}>`, to: [c.email], subject: `Order ${ref} received`, html,
        text: `Thank you! Order ${ref} received. We will contact you to confirm it. Track it here: ${link}` }),
      signal: AbortSignal.timeout(8000),
    });
  } catch (e) { console.error('customer email error', String(e)); }
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  if (req.method === 'OPTIONS') return new Response(null, { status: originOk(origin) ? 204 : 403, headers: headers(origin) });
  if (req.method !== 'POST') return fail(origin, 405, 'Method not allowed.');
  if (!originOk(origin)) return fail(origin, 403, 'Forbidden.');
  if (!(req.headers.get('content-type') ?? '').includes('application/json')) return fail(origin, 415, 'Invalid request.');
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) return fail(origin, 413, 'Request too large.');

  let raw = '';
  try { raw = await req.text(); } catch { return fail(origin, 400, 'Invalid request.'); }
  if (raw.length > MAX_BODY) return fail(origin, 413, 'Request too large.');
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return fail(origin, 400, 'Invalid request.'); }

  const v = validate(body);
  if (typeof v === 'string') return fail(origin, 400, v);
  // Where the site lives on that origin (e.g. "/" or "/salim-zamani/"), for links in emails.
  // Only a short plain path is accepted; the origin itself is the one Cloudflare vouched for below.
  const b = (body as { base?: unknown }).base;
  const basePath = typeof b === 'string' && BASE_PATH.test(b) ? b : '/';
  const site = origin + basePath;

  const ip = (req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || '').split(',')[0].trim().slice(0, 64);
  const why = await verifyTurnstile(v.token, new URL(origin).hostname);
  if (why) {
    console.error('turnstile failed', why);
    return fail(origin, 403, `The security check failed. Please refresh the page and try again. (${why.slice(0, 80)})`);
  }
  const ipHash = ip && env('IP_SALT') ? await sha256Hex(`${env('IP_SALT')}:${ip}`) : null;

  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  const { data, error } = await db.rpc('place_order', { p_customer: v.customer, p_items: v.items, p_ip_hash: ipHash });
  if (error) {
    const code = (error as any).code;
    if (code === 'P0429') return fail(origin, 429, String(error.message));
    if (code === 'P0409') return fail(origin, 409, 'A product in your cart is no longer available. Please review your cart.');
    if (code === '22023' || code === '23514' || code === '22P02') return fail(origin, 400, 'Please check your details and try again.');
    console.error('place_order failed', code);
    return fail(origin, 500, 'We could not place your order. Please try again or order on WhatsApp.');
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.order_ref) return fail(origin, 500, 'We could not place your order. Please try again or order on WhatsApp.');
  const items = Array.isArray(row.items) ? row.items : [];
  const token = /^[0-9a-f]{64}$/.test(String(row.track_token ?? '')) ? String(row.track_token) : '';
  await Promise.all([
    emailOwner(row.order_ref, items, v.customer, site),
    token ? emailCustomer(row.order_ref, items, v.customer, token, site) : Promise.resolve(),
  ]);
  const safeItems = items.map((i: any) => ({ name: String(i.name), quantity: Number(i.quantity) }));
  return reply(origin, 200, { ok: true, ref: row.order_ref, items: safeItems, track: token });
});
