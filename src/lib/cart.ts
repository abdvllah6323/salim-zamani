// The cart lives only in this browser. It stores product ids and quantities,
// never names or anything else: those are always re-read from the database, and the
// server recalculates every total at checkout. Anything malformed is dropped.
import { isUuid } from './catalog';

export interface CartLine { id: string; qty: number }
const KEY = 'sz_cart_v1';
export const MAX_QTY = 20;
export const MAX_LINES = 20;

function sanitize(raw: unknown): CartLine[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Map<string, number>();
  for (const l of raw) {
    if (!l || !isUuid((l as any).id)) continue;
    const q = Math.floor(Number((l as any).qty));
    if (!Number.isFinite(q) || q < 1) continue;
    seen.set((l as any).id, Math.min(MAX_QTY, (seen.get((l as any).id) ?? 0) + q));
  }
  return [...seen].slice(0, MAX_LINES).map(([id, qty]) => ({ id, qty }));
}

export function getCart(): CartLine[] {
  try { return sanitize(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { return []; }
}

function save(lines: CartLine[]) {
  const clean = sanitize(lines);
  try { localStorage.setItem(KEY, JSON.stringify(clean)); } catch { /* private mode: cart lasts for this page only */ }
  window.dispatchEvent(new CustomEvent('cart:change', { detail: clean }));
  return clean;
}

/** Returns false when the cart is full (20 different products). */
export function addToCart(id: string, qty = 1): boolean {
  if (!isUuid(id)) return false;
  const lines = getCart();
  const line = lines.find((l) => l.id === id);
  if (line) line.qty = Math.min(MAX_QTY, line.qty + qty);
  else if (lines.length >= MAX_LINES) return false;
  else lines.push({ id, qty: Math.min(MAX_QTY, Math.max(1, qty)) });
  save(lines);
  return true;
}

export function setQty(id: string, qty: number) {
  save(getCart().map((l) => (l.id === id ? { ...l, qty } : l)).filter((l) => l.qty > 0));
}
export const removeFromCart = (id: string) => save(getCart().filter((l) => l.id !== id));
export const clearCart = () => save([]);
export const cartCount = () => getCart().reduce((n, l) => n + l.qty, 0);

// Keep tabs in sync.
window.addEventListener('storage', (e) => {
  if (e.key === KEY) window.dispatchEvent(new CustomEvent('cart:change', { detail: getCart() }));
});
