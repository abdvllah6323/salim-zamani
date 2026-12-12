// Probes the LIVE Supabase project the way an attacker with the public key would.
// Every write attempted here must be refused. Prints a markdown report.
// (Re-run after each order-function deploy.)
const URL = 'https://oneqzqweuiedmhunrfog.supabase.co';
const KEY = 'sb_publishable_TFnRDp0FHmDuf2JH-49_nQ_8jgdF7Po';
// The live address comes from the workflow (GitHub Pages settings), never from this file.
if (!process.env.SITE_URL) { console.error('Set SITE_URL to the live address, e.g. https://example.com/'); process.exit(2); }
const SITE = new globalThis.URL(process.env.SITE_URL).href.replace(/\/?$/, '/');
const ORIGIN = new globalThis.URL(SITE).origin;
const BASE = new globalThis.URL(SITE).pathname;
const H = { apikey: KEY, 'Content-Type': 'application/json' };
const R = `${URL}/rest/v1`;
const fakeUuid = '00000000-0000-0000-0000-000000000000';
const rows = [];

async function probe(name, url, opts, judge) {
  let status = 0, body = '';
  try {
    const r = await fetch(url, { ...opts, headers: { ...H, ...(opts?.headers || {}) } });
    status = r.status;
    body = await r.text();
  } catch (e) { body = String(e); }
  const pass = judge(status, body);
  const short = body.slice(0, 140).replace(/\s+/g, ' ').replace(/\|/g, '/');
  rows.push(`| ${pass ? 'PASS' : '**FAIL**'} | ${name} | ${status} | \`${short}\` |`);
}
const refused = (s) => s >= 400;
const refusedOrEmpty = (s, b) => s >= 400 || b.trim() === '[]';

await probe('Public can list categories', `${R}/categories?select=id,name`, {}, (s, b) => s === 200 && b.includes('Sofas'));
await probe('Public can read live products', `${R}/products?select=id,name,description,images`, {}, (s) => s === 200);
await probe('Hidden product columns blocked', `${R}/products?select=is_published,archived_at`, {}, refused);
await probe('Cannot filter by hidden column', `${R}/products?select=id&is_published=eq.false`, {}, refused);
await probe('Cannot read hidden products by id trick', `${R}/products?select=id,name&or=(archived_at.not.is.null,is_published.eq.false)`, {}, refused);
await probe('select=* on products blocked', `${R}/products?select=*`, {}, refused);
await probe('Orders unreadable', `${R}/orders?select=*`, {}, refused);
await probe('Order items unreadable', `${R}/order_items?select=*`, {}, refused);
await probe('Cannot create order directly', `${R}/orders`, { method: 'POST', body: JSON.stringify({ customer_name: 'Probe', phone: '08000000000', address: 'probe address', city: 'Kaduna', total_ngn: 1 }) }, refused);
await probe('Cannot create product', `${R}/products`, { method: 'POST', body: JSON.stringify({ name: 'Probe', description: 'probe' }) }, refused);
await probe('Cannot edit products', `${R}/products?id=neq.${fakeUuid}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ name: 'Hacked' }) }, refusedOrEmpty);
await probe('Cannot delete products', `${R}/products?id=neq.${fakeUuid}`, { method: 'DELETE', headers: { Prefer: 'return=representation' } }, refusedOrEmpty);
await probe('Cannot add categories', `${R}/categories`, { method: 'POST', body: JSON.stringify({ slug: 'probe', name: 'Probe' }) }, refused);
await probe('Cannot call place_order', `${R}/rpc/place_order`, { method: 'POST', body: JSON.stringify({ p_customer: {}, p_items: [] }) }, refused);
await probe('Cannot call is_admin', `${R}/rpc/is_admin`, { method: 'POST', body: '{}', headers: { 'Content-Profile': 'private' } }, refused);
await probe('Admin list not exposed', `${R}/admins?select=*`, { headers: { 'Accept-Profile': 'private' } }, refused);
await probe('Audit log not exposed', `${R}/audit_log?select=*`, { headers: { 'Accept-Profile': 'private' } }, refused);
await probe('Sign-ups disabled', `${URL}/auth/v1/signup`, { method: 'POST', body: JSON.stringify({ email: `probe${Date.now()}@example.com`, password: 'Probe-Password-123!' }) }, refused);
await probe('Anonymous sign-in disabled', `${URL}/auth/v1/signup`, { method: 'POST', body: '{}' }, refused);
await probe('Cannot list photo bucket', `${URL}/storage/v1/object/list/product-images`, { method: 'POST', body: JSON.stringify({ prefix: '', limit: 100 }) }, refusedOrEmpty);
await probe('Cannot upload photo', `${URL}/storage/v1/object/product-images/products/${fakeUuid}/probe.png`, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: 'x' }, refused);
await probe('GraphQL endpoint gone', `${URL}/graphql/v1`, { method: 'POST', body: JSON.stringify({ query: '{ __typename }' }) }, (s, b) => s >= 400 || /error/i.test(b));
await probe('Tracking: random token finds nothing', `${R}/rpc/track_order`, { method: 'POST', body: JSON.stringify({ p_token: 'f'.repeat(64) }) }, (s, b) => (s === 200 && b.trim() === '[]') || s === 404);
await probe('Tracking: injection attempt finds nothing', `${R}/rpc/track_order`, { method: 'POST', body: JSON.stringify({ p_token: "' or 1=1 --" }) }, (s, b) => (s === 200 && b.trim() === '[]') || s === 404);
await probe('Tracking: cannot list orders by status', `${R}/orders?select=ref,track_token&status=eq.received`, {}, refused);
await probe('Admin stats closed to the public', `${R}/rpc/admin_stats`, { method: 'POST', body: '{}' }, refused);
await probe('Admin status closed to the public', `${R}/rpc/admin_status`, { method: 'POST', body: '{}' }, refused);
await probe('Admin page not indexed', `${SITE}robots.txt`, { headers: {} }, (s, b) => s === 404 || b.includes(`Disallow: ${BASE}admin/`));
const FN = `${URL}/functions/v1/place-order`;
const goodItem = { product_id: fakeUuid, quantity: 1 };
const cust = { name: 'Probe Test', phone: '08000000000', address: 'probe address', city: 'Kaduna' };
await probe('Order function: other websites blocked', FN, { method: 'POST', headers: { Origin: 'https://evil.example' }, body: JSON.stringify({ customer: cust, items: [goodItem], turnstileToken: 'x' }) }, refused);
await probe('Order function: plain-http origin refused', FN, { method: 'POST', headers: { Origin: 'http://evil.example' }, body: JSON.stringify({ customer: cust, items: [goodItem], turnstileToken: 'x' }) }, refused);
await probe('Order function: fake robot-check token refused', FN, { method: 'POST', headers: { Origin: ORIGIN }, body: JSON.stringify({ customer: cust, items: [goodItem], turnstileToken: 'fake' }) }, refused);
await probe('Order function: no robot-check token refused', FN, { method: 'POST', headers: { Origin: ORIGIN }, body: JSON.stringify({ customer: cust, items: [goodItem] }) }, refused);
await probe('Order function: honeypot refused', FN, { method: 'POST', headers: { Origin: ORIGIN }, body: JSON.stringify({ customer: cust, items: [goodItem], turnstileToken: 'x', website: 'spam' }) }, refused);
await probe('Order function: GET refused', FN, { method: 'GET', headers: { Origin: ORIGIN } }, refused);
await probe('Order function: huge body refused', FN, { method: 'POST', headers: { Origin: ORIGIN }, body: JSON.stringify({ customer: { ...cust, note: 'x'.repeat(20000) }, items: [goodItem], turnstileToken: 'x' }) }, refused);
await probe('Website is up with CSP', SITE, { headers: {} }, (s, b) => s === 200 && /http-equiv="content-security-policy"/i.test(b));

const fails = rows.filter((r) => r.includes('FAIL')).length;
console.log(`# Live attack report\n\n${new Date().toISOString()}\n\n**${rows.length - fails}/${rows.length} passed**\n\n| Result | Check | HTTP | Response |\n|---|---|---|---|\n${rows.join('\n')}`);
