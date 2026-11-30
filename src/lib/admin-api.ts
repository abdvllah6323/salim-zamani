// Everything the dashboard does goes through here. The database checks every
// call (admin + 2FA + session < 12h); this file never decides access itself.
import { supabase } from './supabase';
import { isUuid, type Category, type Product } from './catalog';

const DEMO = import.meta.env.PUBLIC_DEMO === '1';

export type Status = 'received' | 'approved' | 'cancelled' | 'delivered';
export interface OrderItem { name: string; quantity: number; unit_price_ngn: number; line_total_ngn: number }
export interface Order {
  id: string; ref: string; status: Status; customer_name: string; phone: string; email: string | null;
  address: string; city: string; note: string; total_ngn: number; admin_note: string;
  created_at: string; approved_at: string | null; cancelled_at: string | null; delivered_at: string | null;
  items: OrderItem[];
}
export interface AdminProduct extends Product { is_published: boolean; is_featured: boolean; featured_rank: number; archived_at: string | null }
export interface Stats { new_orders: number; to_deliver: number; delivered_month: number; revenue_month: number; live_products: number; hidden_products: number; featured_products: number }
export interface AdminStatus { is_admin: boolean; is_listed: boolean; aal: string; session_expires_at: string | null }
export interface Factor { id: string; friendly_name: string; status: string; created_at: string }

let mock: typeof import('./admin-demo') | null = null;
const m = async () => (mock ??= await import('./admin-demo'));
const fail = (e: unknown): never => { throw e instanceof Error ? e : new Error(String((e as any)?.message ?? e)); };

// ---------------- auth ----------------
export async function signIn(email: string, password: string) {
  if (DEMO) return (await m()).signIn(email, password);
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) fail(error);
}
export async function hasSession() {
  if (DEMO) return (await m()).hasSession();
  const { data } = await supabase.auth.getSession();
  return Boolean(data.session);
}
export async function signOut(everywhere = false) {
  if (DEMO) return (await m()).signOut();
  await supabase.auth.signOut({ scope: everywhere ? 'global' : 'local' });
}
export async function aal() {
  if (DEMO) return (await m()).aal();
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) fail(error);
  return { current: data!.currentLevel, next: data!.nextLevel };
}
export async function factors(): Promise<Factor[]> {
  if (DEMO) return (await m()).factors();
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) fail(error);
  return (data!.all ?? []).filter((f) => f.factor_type === 'totp')
    .map((f) => ({ id: f.id, friendly_name: f.friendly_name ?? 'Authenticator', status: f.status, created_at: f.created_at }));
}
export async function enroll(name: string) {
  if (DEMO) return (await m()).enroll(name);
  // Clean up half-finished enrolments so they don't pile up.
  for (const f of await factors()) if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: name.slice(0, 40) });
  if (error) fail(error);
  return { id: data!.id, qr: data!.totp.qr_code, secret: data!.totp.secret };
}
export async function verifyCode(factorId: string, code: string) {
  if (!/^\d{6}$/.test(code)) throw new Error('Enter the 6-digit code.');
  if (DEMO) return (await m()).verify(code);
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) fail(error);
}
export async function removeFactor(factorId: string) {
  if (DEMO) return (await m()).removeFactor(factorId);
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) fail(error);
}
/**
 * Password change, guarded three ways: the current password is checked by signing in again,
 * a fresh authenticator code is required, and every other signed-in device is then signed out.
 * Step 1 (checkPassword) can leave the session at aal1 until step 2 succeeds; the caller handles that.
 */
export async function checkPassword(current: string) {
  if (DEMO) return (await m()).checkPassword(current);
  const email = await userEmail();
  const { error } = await supabase.auth.signInWithPassword({ email, password: current });
  if (error) throw new Error(/invalid/i.test(error.message) ? 'Your current password is wrong.' : error.message);
}
export async function verifyAnyFactor(code: string) {
  if (!/^\d{6}$/.test(code)) throw new Error('Enter the 6-digit code.');
  if (DEMO) return (await m()).verify(code);
  const fs = (await factors()).filter((f) => f.status === 'verified');
  let last: unknown = null;
  for (const f of fs) {
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: f.id, code });
    if (!error) return;
    last = error;
  }
  fail(last ?? new Error('Invalid code'));
}
export async function setNewPassword(next: string) {
  if (DEMO) return;
  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) fail(error);
  await supabase.auth.signOut({ scope: 'others' });
}

export async function userEmail() {
  if (DEMO) return 'salimzamanifurnitures@gmail.com';
  const { data } = await supabase.auth.getUser();
  return data.user?.email ?? '';
}
export async function status(): Promise<AdminStatus> {
  if (DEMO) return (await m()).status();
  const { data, error } = await supabase.rpc('admin_status');
  if (error) fail(error);
  const r: any = Array.isArray(data) ? data[0] : data;
  return { is_admin: r?.is_admin === true, is_listed: r?.is_listed === true, aal: String(r?.aal ?? ''), session_expires_at: r?.session_expires_at ?? null };
}

// ---------------- dashboard ----------------
export async function stats(): Promise<Stats> {
  if (DEMO) return (await m()).stats();
  const { data, error } = await supabase.rpc('admin_stats');
  if (error) fail(error);
  const r: any = (Array.isArray(data) ? data[0] : data) ?? {};
  const n = (k: string) => Number(r[k]) || 0;
  return { new_orders: n('new_orders'), to_deliver: n('to_deliver'), delivered_month: n('delivered_month'), revenue_month: n('revenue_month'),
    live_products: n('live_products'), hidden_products: n('hidden_products'), featured_products: n('featured_products') };
}

const ORDER_COLS = 'id,ref,status,customer_name,phone,email,address,city,note,total_ngn,admin_note,created_at,approved_at,cancelled_at,delivered_at,order_items(product_name,quantity,unit_price_ngn,line_total_ngn)';
function toOrder(r: any): Order {
  return {
    id: String(r.id), ref: String(r.ref), status: r.status, customer_name: String(r.customer_name ?? ''), phone: String(r.phone ?? ''),
    email: r.email ? String(r.email) : null, address: String(r.address ?? ''), city: String(r.city ?? ''), note: String(r.note ?? ''),
    total_ngn: Number(r.total_ngn) || 0, admin_note: String(r.admin_note ?? ''), created_at: String(r.created_at),
    approved_at: r.approved_at ?? null, cancelled_at: r.cancelled_at ?? null, delivered_at: r.delivered_at ?? null,
    items: (r.order_items ?? []).map((i: any) => ({ name: String(i.product_name), quantity: Number(i.quantity), unit_price_ngn: Number(i.unit_price_ngn), line_total_ngn: Number(i.line_total_ngn) })),
  };
}
export async function listOrders(filter: Status | 'all', limit = 60): Promise<Order[]> {
  if (DEMO) return (await m()).listOrders(filter);
  let q = supabase.from('orders').select(ORDER_COLS).order('created_at', { ascending: false }).limit(limit);
  if (filter !== 'all') q = q.eq('status', filter);
  const { data, error } = await q;
  if (error) fail(error);
  return (data ?? []).map(toOrder);
}
export async function getOrder(id: string): Promise<Order | null> {
  if (!isUuid(id)) return null;
  if (DEMO) return (await m()).getOrder(id);
  const { data, error } = await supabase.from('orders').select(ORDER_COLS).eq('id', id).maybeSingle();
  if (error) fail(error);
  return data ? toOrder(data) : null;
}
export async function setStatus(id: string, next: Exclude<Status, 'received'>) {
  if (DEMO) return (await m()).setStatus(id, next);
  const { data, error } = await supabase.from('orders').update({ status: next }).eq('id', id).select('status').maybeSingle();
  if (error) fail(error);
  if (data?.status !== next) throw new Error('The order could not be updated. Please refresh.');
}
export async function setOrderNote(id: string, note: string) {
  if (DEMO) return;
  const { error } = await supabase.from('orders').update({ admin_note: note.slice(0, 2000) }).eq('id', id);
  if (error) fail(error);
}
/** Calls back when a new order arrives. Returns an unsubscribe function. */
export function onNewOrder(cb: () => void) {
  if (DEMO) return () => {};
  const ch = supabase.channel('admin-orders')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders' }, () => cb())
    .subscribe();
  return () => { supabase.removeChannel(ch); };
}

// ---------------- products ----------------
const P_COLS = 'id,name,description,price_ngn,category_id,images,created_at,is_published,is_featured,featured_rank,archived_at';
export async function listProducts(): Promise<AdminProduct[]> {
  if (DEMO) return (await m()).listProducts();
  const { data, error } = await supabase.from('products').select(P_COLS).order('created_at', { ascending: false }).limit(500);
  if (error) fail(error);
  return (data ?? []) as AdminProduct[];
}
export interface ProductInput { id: string; name: string; description: string; price_ngn: number; category_id: number | null; images: string[]; is_published: boolean; is_featured: boolean }
export async function saveProduct(p: ProductInput, isNew: boolean) {
  if (DEMO) return (await m()).saveProduct(p, isNew);
  const row = { name: p.name, description: p.description, price_ngn: p.price_ngn, category_id: p.category_id, images: p.images, is_published: p.is_published, is_featured: p.is_featured };
  const { error } = isNew
    ? await supabase.from('products').insert({ id: p.id, ...row })
    : await supabase.from('products').update(row).eq('id', p.id);
  if (error) fail(error);
}
export async function patchProduct(id: string, patch: Partial<Pick<AdminProduct, 'is_published' | 'is_featured' | 'featured_rank' | 'archived_at'>>) {
  if (DEMO) return (await m()).patchProduct(id, patch);
  const { error } = await supabase.from('products').update(patch).eq('id', id);
  if (error) fail(error);
}
export async function deleteProduct(p: AdminProduct) {
  if (DEMO) return (await m()).deleteProduct(p.id);
  const { error } = await supabase.from('products').delete().eq('id', p.id);
  if (error) fail(error);
  if (p.images.length) await supabase.storage.from('product-images').remove(p.images);
}
export async function uploadImage(productId: string, blob: Blob): Promise<string> {
  if (!isUuid(productId)) throw new Error('Invalid product');
  const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
  const name = crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  const path = `products/${productId}/${name}.${ext}`;
  if (DEMO) return (await m()).upload(path, blob);
  const { error } = await supabase.storage.from('product-images').upload(path, blob, { contentType: blob.type, upsert: false, cacheControl: '31536000' });
  if (error) fail(error);
  return path;
}
export async function removeImages(paths: string[]) {
  if (DEMO || !paths.length) return;
  await supabase.storage.from('product-images').remove(paths);
}
export type { Category };
