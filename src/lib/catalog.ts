// Read-only access to the public catalogue.
// Everything the visitor can type or put in the URL is validated here
// before it reaches the database.
import { supabase, imageUrl as storageUrl } from './supabase';

export interface Category { id: number; slug: string; name: string; sort: number }
export interface Product {
  id: string;
  name: string;
  description: string;
  category_id: number | null;
  images: string[];
  created_at: string;
}
export type Sort = 'newest' | 'name';

const DEMO = import.meta.env.PUBLIC_DEMO === '1';
const COLS = 'id,name,description,category_id,images,created_at';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const PAGE_SIZE = 24;

export const isUuid = (s: unknown): s is string => typeof s === 'string' && UUID.test(s);
export const isSlug = (s: unknown): s is string => typeof s === 'string' && /^[a-z0-9-]{1,40}$/.test(s);
export const isSort = (s: unknown): s is Sort => s === 'newest' || s === 'name';

/** Letters, numbers, spaces and a little punctuation only; wildcards are stripped. */
export function cleanSearch(raw: unknown): string {
  return String(raw ?? '')
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N} '&-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

/** Anything coming back from the network is re-checked before use. */
function toProduct(r: any): Product | null {
  if (!r || !isUuid(r.id)) return null;
  return {
    id: r.id,
    name: String(r.name ?? '').slice(0, 120),
    description: String(r.description ?? '').slice(0, 2000),
    category_id: Number.isInteger(r.category_id) ? r.category_id : null,
    images: Array.isArray(r.images) ? r.images.filter((p: unknown) => typeof p === 'string').slice(0, 8) : [],
    created_at: String(r.created_at ?? ''),
  };
}
const toProducts = (rows: unknown): Product[] =>
  (Array.isArray(rows) ? rows : []).map(toProduct).filter((p): p is Product => p !== null);

export function imageUrl(path: string): string {
  if (DEMO && path.startsWith('demo/')) return `${import.meta.env.BASE_URL}img/${path.slice(5)}.webp`;
  if (DEMO && path.startsWith('demo-blob:')) return path.slice(10);
  return storageUrl(path);
}

async function demo() {
  return (await import('./demo-data')).default;
}

export async function getCategories(): Promise<Category[]> {
  if (DEMO) return (await demo()).categories;
  const { data, error } = await supabase.from('categories').select('id,slug,name,sort').order('sort');
  if (error) throw error;
  return (data ?? []).filter((c) => Number.isInteger(c.id) && isSlug(c.slug)) as Category[];
}

export async function listProducts(opts: { categoryId?: number | null; q?: string; sort?: Sort; page?: number }) {
  const q = cleanSearch(opts.q);
  const sort = isSort(opts.sort) ? opts.sort : 'newest';
  const page = Math.max(0, Math.min(200, Math.floor(opts.page ?? 0)));
  const from = page * PAGE_SIZE;

  if (DEMO) {
    let rows = [...(await demo()).products];
    if (opts.categoryId) rows = rows.filter((p) => p.category_id === opts.categoryId);
    if (q) rows = rows.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()));
    rows.sort(sort === 'name' ? (a, b) => a.name.localeCompare(b.name) : (a, b) => b.created_at.localeCompare(a.created_at));
    await new Promise((r) => setTimeout(r, 250));
    return { items: rows.slice(from, from + PAGE_SIZE), total: rows.length };
  }

  let query = supabase.from('products').select(COLS, { count: 'exact' });
  if (opts.categoryId && Number.isInteger(opts.categoryId)) query = query.eq('category_id', opts.categoryId);
  if (q) query = query.ilike('name', `%${q}%`);
  query = sort === 'name' ? query.order('name', { ascending: true }) : query.order('created_at', { ascending: false });
  const { data, error, count } = await query.range(from, from + PAGE_SIZE - 1);
  if (error) throw error;
  return { items: toProducts(data), total: count ?? 0 };
}

export async function getProduct(id: unknown): Promise<Product | null> {
  if (!isUuid(id)) return null;
  if (DEMO) return (await demo()).products.find((p) => p.id === id) ?? null;
  const { data, error } = await supabase.from('products').select(COLS).eq('id', id).maybeSingle();
  if (error) throw error;
  return toProduct(data);
}

export async function getRelated(p: Product, limit = 4): Promise<Product[]> {
  if (DEMO) return (await demo()).products.filter((x) => x.id !== p.id && x.category_id === p.category_id).slice(0, limit);
  if (!p.category_id) return [];
  const { data, error } = await supabase.from('products').select(COLS)
    .eq('category_id', p.category_id).neq('id', p.id)
    .order('created_at', { ascending: false }).limit(limit);
  if (error) return [];
  return toProducts(data);
}

export async function getFeatured(limit = 8): Promise<Product[]> {
  if (DEMO) return (await demo()).products.slice(0, Math.min(limit, 6));
  const { data, error } = await supabase.from('products').select(COLS)
    .eq('is_featured', true).order('featured_rank').order('created_at', { ascending: false }).limit(Math.max(1, Math.min(48, limit)));
  if (error) return [];
  return toProducts(data);
}

/** Current details for the products in a cart. Unknown, hidden or archived ids are simply missing. */
export async function getProductsByIds(ids: string[]): Promise<Map<string, Product>> {
  const clean = [...new Set(ids.filter(isUuid))].slice(0, 20);
  if (!clean.length) return new Map();
  if (DEMO) {
    const all = (await demo()).products;
    return new Map(all.filter((p) => clean.includes(p.id)).map((p) => [p.id, p]));
  }
  const { data, error } = await supabase.from('products').select(COLS).in('id', clean);
  if (error) throw error;
  return new Map(toProducts(data).map((p) => [p.id, p]));
}

/** Every live product, newest first (for the in-store QR page). */
export async function getAllProducts(): Promise<Product[]> {
  if (DEMO) { await new Promise((r) => setTimeout(r, 250)); return [...(await demo()).products]; }
  const { data, error } = await supabase.from('products').select(COLS).order('created_at', { ascending: false }).limit(300);
  if (error) throw error;
  return toProducts(data);
}
