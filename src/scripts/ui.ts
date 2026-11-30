// DOM helpers. Data is only ever set with textContent / properties, never innerHTML.
import { imageUrl, type Category, type Product } from '../lib/catalog';
import { addToCart } from '../lib/cart';

export const BASE = import.meta.env.BASE_URL;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, cls?: string | null, text?: string | null, attrs?: Record<string, string>,
): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  if (attrs) for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

/** Photos fade in over a shimmer once they have loaded, so slow connections never show blank boxes. */
export function fadeImg(img: HTMLImageElement) {
  img.classList.add('fade');
  const done = () => { img.classList.add('ld'); img.parentElement?.classList.add('ld'); };
  if (img.complete && img.naturalWidth) done();
  else { img.addEventListener('load', done, { once: true }); img.addEventListener('error', done, { once: true }); }
  return img;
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

/** Plain taps open the quick view; ctrl/cmd/middle-click still open the full page. */
function quickOpen(link: HTMLAnchorElement, p: Product, cat?: Category) {
  link.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    import('./quickview').then((m) => m.openQuickView(p, cat)).catch(() => { location.href = link.href; });
  });
}

export function productCard(p: Product, cats?: Map<number, Category>) {
  const card = el('article', 'pcard');
  const link = el('a', 'pcard-link', null, { href: productHref(p.id), 'aria-label': p.name });
  const ph = el('div', 'pcard-ph');
  if (p.images[0]) {
    const img = el('img');
    img.src = imageUrl(p.images[0]);
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    ph.append(fadeImg(img));
  } else {
    ph.append(icon('sofa', 'ic pcard-noimg'));
  }
  link.append(ph);
  card.append(link);
  const catObj = p.category_id != null ? cats?.get(p.category_id) : undefined;
  const cat = catObj?.name;
  if (cat) card.append(el('span', 'pcard-cat glass', cat));
  quickOpen(link, p, catObj);
  const info = el('div', 'pcard-info glass');
  const txt = el('div', 'pcard-txt');
  txt.append(el('h3', null, p.name));
  info.append(txt, addButton(p));
  card.append(info);
  return card;
}

/** Large showcase card used for Featured products. */
export function featuredCard(p: Product, cats?: Map<number, Category>) {
  const card = el('article', 'fcard');
  const link = el('a', 'fcard-link', null, { href: productHref(p.id), 'aria-label': p.name });
  const ph = el('div', 'fcard-ph');
  if (p.images[0]) {
    const img = el('img');
    img.src = imageUrl(p.images[0]);
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    ph.append(fadeImg(img));
  } else ph.append(icon('sofa', 'ic pcard-noimg'));
  const catObj = p.category_id != null ? cats?.get(p.category_id) : undefined;
  const cat = catObj?.name;
  quickOpen(link, p, catObj);
  const bd = el('div', 'fcard-bd');
  if (cat) bd.append(el('span', 'fcard-cat', cat));
  bd.append(el('h3', null, p.name));
  const row = el('div', 'fcard-row');
  const more = el('a', 'fcard-more', null, { href: productHref(p.id) });
  more.append(el('span', null, 'View details'), icon('arrow', ''));
  quickOpen(more, p, catObj);
  row.append(more, addButton(p));
  bd.append(row);
  link.append(ph);
  card.append(link, bd);
  return card;
}

/** Round cart-with-plus button. */
export function addButton(p: Product, qty: () => number = () => 1) {
  const b = el('button', 'addbtn', null, { type: 'button', 'aria-label': `Add ${p.name} to cart` });
  b.append(icon('cartplus'));
  b.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!addToCart(p.id, qty())) { toast('Your cart is full (20 different pieces). Place this order first.'); return; }
    b.classList.add('done');
    b.replaceChildren(icon('check'));
    toast(`Added to cart: ${p.name}`);
    setTimeout(() => { b.classList.remove('done'); b.replaceChildren(icon('cartplus')); }, 1400);
  });
  return b;
}

let toastTimer: number | undefined;
export function toast(message: string) {
  let t = document.getElementById('toast');
  if (!t) {
    t = el('div', 'toast glass', null, { id: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(t);
  }
  t.replaceChildren(icon('check'), el('span', null, message));
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t!.classList.remove('show'), 2600);
}

export function skeletonCards(n: number) {
  return Array.from({ length: n }, () => {
    const d = el('div', 'pcard sk', null, { 'aria-hidden': 'true' });
    const info = el('div', 'pcard-info glass');
    info.append(el('span', 'sk-line w80'), el('span', 'sk-line w40'));
    d.append(el('div', 'pcard-ph'), info);
    return d;
  });
}

export function skeletonFeatured(n: number) {
  return Array.from({ length: n }, () => {
    const c = el('div', 'fcard sk', null, { 'aria-hidden': 'true' });
    const bd = el('div', 'fcard-bd');
    const row = el('span', 'sk-row');
    row.append(el('span', 'sk-line w40'), el('span', 'sk-circle'));
    bd.append(el('span', 'sk-line w30'), el('span', 'sk-line w80'), row);
    c.append(el('div', 'fcard-ph'), bd);
    return c;
  });
}

export function skeletonChips(n: number) {
  return Array.from({ length: n }, (_, i) => el('span', `chip sk-chip w${[40, 60, 52, 80, 64, 70][i % 6]}`, null, { 'aria-hidden': 'true' }));
}
