// Orders placed from this device, so customers can find their tracking page again
// without needing an account. Only the order number and private token are kept.
import { supabase } from './supabase';

export interface SavedOrder { ref: string; token: string; at: string }
export interface Tracked {
  order_ref: string; status: 'received' | 'approved' | 'cancelled' | 'delivered';
  created_at: string; approved_at: string | null; cancelled_at: string | null; delivered_at: string | null;
  total_ngn: number; first_name: string; items: { name: string; quantity: number; line_total_ngn: number }[];
}
const KEY = 'sz_orders_v1';
export const isToken = (t: unknown): t is string => typeof t === 'string' && /^[0-9a-f]{64}$/.test(t);
const isRef = (r: unknown): r is string => typeof r === 'string' && /^SZ-[A-Z0-9]{4,12}$/.test(r);
export const trackHref = (token: string) => `${import.meta.env.BASE_URL}track/?t=${token}`;

export function savedOrders(): SavedOrder[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
    return (Array.isArray(raw) ? raw : [])
      .filter((o) => o && isRef(o.ref) && isToken(o.token))
      .map((o) => ({ ref: o.ref, token: o.token, at: String(o.at ?? '').slice(0, 40) }))
      .slice(0, 20);
  } catch { return []; }
}

export function saveOrder(ref: string, token: string) {
  if (!isRef(ref) || !isToken(token)) return;
  const list = [{ ref, token, at: new Date().toISOString() }, ...savedOrders().filter((o) => o.token !== token)].slice(0, 20);
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* ignore */ }
}

const STATUSES = ['received', 'approved', 'cancelled', 'delivered'];
export async function trackOrder(token: string): Promise<Tracked | null> {
  if (!isToken(token)) return null;
  if (import.meta.env.PUBLIC_DEMO === '1') return (await import('./demo-data')).demoTracked(token);
  const { data, error } = await supabase.rpc('track_order', { p_token: token });
  if (error) throw error;
  const r: any = Array.isArray(data) ? data[0] : data;
  if (!r || !STATUSES.includes(r.status)) return null;
  return {
    order_ref: String(r.order_ref).slice(0, 20), status: r.status,
    created_at: String(r.created_at), approved_at: r.approved_at ?? null, cancelled_at: r.cancelled_at ?? null,
    delivered_at: r.delivered_at ?? null, total_ngn: Number(r.total_ngn) || 0, first_name: String(r.first_name ?? '').slice(0, 40),
    items: (Array.isArray(r.items) ? r.items : []).slice(0, 20).map((i: any) => ({
      name: String(i?.name ?? '').slice(0, 120), quantity: Number(i?.quantity) || 1, line_total_ngn: Number(i?.line_total_ngn) || 0,
    })),
  };
}
