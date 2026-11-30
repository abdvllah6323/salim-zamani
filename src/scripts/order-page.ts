// In-store page opened from the QR code: every live product, a category filter,
// and "Order now" on each card (goes straight to a tracked checkout).
import { getAllProducts, getCategories, imageUrl, isSlug, type Category, type Product } from '../lib/catalog';
import { addToCart, getCart } from '../lib/cart';
import { waLink } from '../lib/config';
import { el, icon, fadeImg, productHref, BASE, toast } from './ui';
import { reveal } from './motion';

const $ = (id: string) => document.getElementById(id)!;
let all: Product[] = [];
let cats: Category[] = [];
let slug = isSlug(new URLSearchParams(location.search).get('c')) ? new URLSearchParams(location.search).get('c')! : '';

function card(p: Product) {
  const cat = cats.find((c) => c.id === p.category_id);
  const c = el('article', 'scard');
  const ph = el('a', 'scard-ph', null, { href: productHref(p.id), 'aria-label': p.name });
  if (p.images[0]) { const img = el('img'); img.src = imageUrl(p.images[0]); img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; ph.append(fadeImg(img)); }
  else ph.append(icon('sofa', 'ic pcard-noimg'));
  if (p.images.length > 1) ph.append(el('span', 'scard-count', `${p.images.length} photos`));
  const bd = el('div', 'scard-bd');
  if (cat) bd.append(el('span', 'scard-cat', cat.name));
  bd.append(el('h2', null, p.name));
  if (p.description) bd.append(el('p', 'scard-desc', p.description));
  const btns = el('div', 'scard-btns');
  const order = el('button', 'btn btn-add', null, { type: 'button' });
  order.append(icon('check2', ''), el('span', null, 'Order now'));
  order.addEventListener('click', () => {
    if (!getCart().some((l) => l.id === p.id) && !addToCart(p.id, 1)) { toast('Your cart is full. Please place that order first.'); return; }
    location.href = `${BASE}checkout/`;
  });
  const wa = el('a', 'btn btn-soft scard-wa', null, { href: waLink(`Hello Salim Zamani Furnitures, I'm in your shop and I'm interested in "${p.name}".`), target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Ask about ${p.name} on WhatsApp` });
  wa.append(icon('chat', ''));
  btns.append(order, wa);
  bd.append(btns);
  c.append(ph, bd);
  return c;
}

function render() {
  const list = $('s-list');
  const cat = cats.find((c) => c.slug === slug);
  const rows = cat ? all.filter((p) => p.category_id === cat.id) : all;
  list.removeAttribute('aria-busy');
  list.replaceChildren(...rows.map(card));
  reveal(list.children, 60);
  $('s-count').textContent = rows.length ? `${rows.length} ${rows.length === 1 ? 'piece' : 'pieces'}${cat ? ` in ${cat.name}` : ''}` : '';
  $('s-empty').hidden = rows.length > 0;
  const chips = $('s-chips');
  const used = new Set(all.map((p) => p.category_id));
  const make = (label: string, value: string) => {
    const b = el('button', 'chip', label, { type: 'button', 'aria-pressed': String(value === slug) });
    b.addEventListener('click', () => {
      slug = value;
      history.replaceState(null, '', value ? `?c=${value}` : location.pathname);
      render();
      window.scrollTo({ top: $('s-chips').closest('.store')!.getBoundingClientRect().top + scrollY - 80, behavior: 'smooth' });
    });
    return b;
  };
  chips.replaceChildren(make('All', ''), ...cats.filter((c) => used.has(c.id)).map((c) => make(c.name, c.slug)));
}

async function load() {
  $('s-error').hidden = true;
  try {
    [all, cats] = await Promise.all([getAllProducts(), getCategories().catch(() => [])]);
    if (slug && !cats.some((c) => c.slug === slug)) slug = '';
    render();
  } catch {
    $('s-list').replaceChildren();
    $('s-error').hidden = false;
  }
}
$('s-retry').addEventListener('click', load);
load();
