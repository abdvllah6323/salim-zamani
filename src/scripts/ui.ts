// DOM helpers. Data is only ever set with textContent / properties, never innerHTML.
import { imageUrl, type Category, type Product } from '../lib/catalog';

export const BASE = import.meta.env.BASE_URL;
export const naira = (n: number) =>
  new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(n);

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, cls?: string | null, text?: string | null, attrs?: Record<string, string>,
): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  if (attrs) for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

export function icon(name: string, cls = 'ic') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

export const productHref = (id: string) => `${BASE}product/?id=${encodeURIComponent(id)}`;

export function productCard(p: Product, cats?: Map<number, Category>) {
  const a = el('a', 'pcard', null, { href: productHref(p.id) });
  const ph = el('div', 'pcard-ph');
  if (p.images[0]) {
    const img = el('img');
    img.src = imageUrl(p.images[0]);
    img.alt = p.name;
    img.loading = 'lazy';
    img.decoding = 'async';
    ph.append(img);
  } else {
    ph.append(icon('sofa', 'ic pcard-noimg'));
  }
  const bd = el('div', 'pcard-bd');
  const cat = p.category_id != null ? cats?.get(p.category_id)?.name : undefined;
  if (cat) bd.append(el('span', 'pcard-cat', cat));
  bd.append(el('h3', null, p.name), el('span', 'pcard-price', naira(p.price_ngn)));
  a.append(ph, bd);
  return a;
}

export function skeletonCards(n: number) {
  return Array.from({ length: n }, () => {
    const d = el('div', 'pcard sk', null, { 'aria-hidden': 'true' });
    d.append(el('div', 'pcard-ph'), el('div', 'pcard-bd'));
    (d.lastChild as HTMLElement).append(el('span', 'sk-line w40'), el('span', 'sk-line w80'), el('span', 'sk-line w30'));
    return d;
  });
}
