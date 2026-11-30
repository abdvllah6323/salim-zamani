// LOCAL PREVIEW ONLY (PUBLIC_DEMO=1): an in-memory stand-in for Supabase so the
// dashboard can be screenshotted without touching real data. Never shipped.
import demo from './demo-data';
import type { AdminProduct, AdminStatus, Factor, Order, ProductInput, Stats, Status } from './admin-api';

const S = sessionStorage;
const get = (k: string) => S.getItem(`demo-${k}`) === '1';
const set = (k: string, v: boolean) => S.setItem(`demo-${k}`, v ? '1' : '0');

export async function signIn(_email: string, password: string) {
  await new Promise((r) => setTimeout(r, 500));
  if (password.length < 6) throw new Error('Invalid login credentials');
  set('in', true);
}
export const hasSession = () => get('in');
export const signOut = () => { set('in', false); set('aal2', false); };
export const aal = () => ({ current: get('aal2') ? 'aal2' : 'aal1', next: get('enrolled') ? 'aal2' : 'aal1' });
export const factors = (): Factor[] => (get('enrolled') ? [{ id: 'f1', friendly_name: "Salim's phone", status: 'verified', created_at: '2026-11-29T20:00:00Z' }] : []);
export function enroll(_name: string) {
  const cells = Array.from({ length: 21 * 21 }, (_, i) => ((i * 7919) % 13 < 6 ? 1 : 0));
  const rects = cells.map((c, i) => (c ? `<rect x="${i % 21}" y="${Math.floor(i / 21)}" width="1" height="1"/>` : '')).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 23 23"><rect x="-1" y="-1" width="23" height="23" fill="#fff"/><g fill="#111">${rects}</g></svg>`;
  return { id: 'f1', qr: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`, secret: 'JBSWY3DPEHPK3PXP' };
}
export async function verify(code: string) {
  await new Promise((r) => setTimeout(r, 400));
  if (code === '000000') throw new Error('Invalid TOTP code entered');
  set('enrolled', true); set('aal2', true);
}
export const removeFactor = (_id: string) => {};
export async function checkPassword(current: string) {
  await new Promise((r) => setTimeout(r, 400));
  if (current !== 'a-long-password') throw new Error('Your current password is wrong.');
  set('aal2', false);
}
export const status = (): AdminStatus => ({ is_admin: get('aal2'), is_listed: true, aal: get('aal2') ? 'aal2' : 'aal1', session_expires_at: new Date(Date.now() + 11.5 * 3600e3).toISOString() });

const ago = (h: number) => new Date(Date.now() - h * 3600e3).toISOString();
const it = (name: string, q: number, p: number) => ({ name, quantity: q, unit_price_ngn: p, line_total_ngn: q * p });
let orders: Order[] = [
  { id: 'a0000000-0000-4000-8000-000000000001', ref: 'SZ-7K3P9Q2A', status: 'received', customer_name: 'Aisha Bello', phone: '0803 123 4567', email: null, address: 'No. 14 Isa Kaita Road, Malali GRA', city: 'Kaduna', note: 'Please call before coming. Gate is blue.', total_ngn: 1700000, admin_note: '', created_at: ago(0.3), approved_at: null, cancelled_at: null, delivered_at: null, items: [it('Sample: Mustard lounge sofa', 2, 850000)] },
  { id: 'a0000000-0000-4000-8000-000000000002', ref: 'SZ-M2X81HDE', status: 'received', customer_name: 'Ibrahim Musa', phone: '0812 555 0199', email: 'ibrahim@example.com', address: '22 Ahmadu Bello Way, Barnawa', city: 'Kaduna', note: '', total_ngn: 680000, admin_note: '', created_at: ago(2.1), approved_at: null, cancelled_at: null, delivered_at: null, items: [it('Sample: Upholstered bed', 1, 680000)] },
  { id: 'a0000000-0000-4000-8000-000000000003', ref: 'SZ-Q4LW0ZB7', status: 'approved', customer_name: 'Fatima Sani', phone: '0706 222 9087', email: null, address: 'Plot 5, Ungwan Rimi', city: 'Kaduna', note: 'Delivery on Saturday morning please', total_ngn: 1850000, admin_note: 'Paid deposit by transfer', created_at: ago(26), approved_at: ago(24), cancelled_at: null, delivered_at: null, items: [it('Sample: Royal silver sofa set', 1, 1450000), it('Sample: Gold accent armchair', 1, 310000), it('Sample: Coffee table', 1, 90000)] },
  { id: 'a0000000-0000-4000-8000-000000000004', ref: 'SZ-T8VN3C1K', status: 'delivered', customer_name: 'Emeka Okafor', phone: '0909 111 2233', email: null, address: 'Sabon Tasha', city: 'Kaduna', note: '', total_ngn: 540000, admin_note: '', created_at: ago(80), approved_at: ago(76), cancelled_at: null, delivered_at: ago(30), items: [it('Sample: Carved-panel wardrobe', 1, 540000)] },
  { id: 'a0000000-0000-4000-8000-000000000005', ref: 'SZ-J5RA9UQ0', status: 'cancelled', customer_name: 'Zainab Yusuf', phone: '0813 777 4410', email: null, address: 'Kawo', city: 'Kaduna', note: '', total_ngn: 990000, admin_note: 'Customer changed mind', created_at: ago(100), approved_at: null, cancelled_at: ago(98), delivered_at: null, items: [it('Sample: Grey modern sofa', 1, 990000)] },
];
if (import.meta.env.PUBLIC_DEMO_XSS === '1') orders.unshift({ ...orders[0], id: 'a0000000-0000-4000-8000-000000000009', ref: 'SZ-XSS00000',
  customer_name: '<img src=x onerror="document.body.dataset.pwned=1">Hacker', phone: '"><script>document.body.dataset.pwned=1</script>',
  address: '<svg onload="document.body.dataset.pwned=1">', note: '<a href="javascript:document.body.dataset.pwned=1">click</a>',
  items: [it('<b onmouseover=alert(1)>x</b>', 1, 1)] });
export const listOrders = (f: Status | 'all') => orders.filter((o) => f === 'all' || o.status === f).map((o) => ({ ...o }));
export const getOrder = (id: string) => orders.find((o) => o.id === id) ?? null;
export async function setStatus(id: string, next: Status) {
  await new Promise((r) => setTimeout(r, 400));
  orders = orders.map((o) => (o.id === id ? { ...o, status: next, [`${next}_at`]: new Date().toISOString() } : o));
}
export function stats(): Stats {
  const live = products.filter((p) => p.is_published && !p.archived_at);
  return { new_orders: orders.filter((o) => o.status === 'received').length, to_deliver: orders.filter((o) => o.status === 'approved').length,
    delivered_month: 1, revenue_month: 540000, live_products: live.length,
    hidden_products: products.filter((p) => !p.is_published && !p.archived_at).length, featured_products: live.filter((p) => p.is_featured).length };
}

let products: AdminProduct[] = demo.products.map((p, i) => ({ ...p, is_published: i !== 6, is_featured: i < 4, featured_rank: i, archived_at: i === 7 ? ago(50) : null }));
export const listProducts = () => products.map((p) => ({ ...p }));
export async function saveProduct(p: ProductInput, isNew: boolean) {
  await new Promise((r) => setTimeout(r, 500));
  const row = { ...p, created_at: new Date().toISOString(), featured_rank: 99, archived_at: null };
  products = isNew ? [row, ...products] : products.map((x) => (x.id === p.id ? { ...x, ...p } : x));
}
export function patchProduct(id: string, patch: Partial<AdminProduct>) { products = products.map((x) => (x.id === id ? { ...x, ...patch } : x)); }
export function deleteProduct(id: string) { products = products.filter((x) => x.id !== id); }
export const upload = (_path: string, blob: Blob) => `demo-blob:${URL.createObjectURL(blob)}`;
